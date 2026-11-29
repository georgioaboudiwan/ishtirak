-- Admin: platform stats (part 2) + consent-based support access (part 3).
-- Part 2 is already applied live. Part 3's tables need running in the Supabase SQL editor
-- (table creation triggers an approval prompt the MCP tools can't answer from the cloud).
--
-- Privacy model: subscriber data is end-to-end encrypted. The server never holds any key
-- or any plaintext, and nothing here changes that. Support access works only when an OWNER
-- turns it on for their own account: the owner seals their business key to the admin's public
-- key, so only the admin's private key can open it. The owner can revoke any time, and every
-- time the admin opens the account it is logged where the owner can see it.

-- ---- Part 2: platform stats (aggregate, no private data) ------------------------------------
create or replace function public.admin_stats() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when not private.is_admin() then null else jsonb_build_object(
    'owners', (select count(*) from public.businesses),
    'subscribers', (select count(*) from public.subscribers),
    'active_subs', (select count(*) from public.subscribers where active and status = 'active' and cut_at is null),
    'collectors', (select count(*) from public.collectors where active),
    'bills', (select count(*) from public.bills),
    'bills_month', (select count(*) from public.bills where month = date_trunc('month', now() at time zone 'Asia/Beirut')::date),
    'payments', (select count(*) from public.payments),
    'payments_30d', (select count(*) from public.payments where paid_at > now() - interval '30 days'),
    'collected_30d', (select coalesce(sum(amount), 0) from public.payments where paid_at > now() - interval '30 days'),
    'errors_24h', (select count(*) from public.app_logs where level = 'error' and created_at > now() - interval '24 hours'),
    'generators', (select coalesce(jsonb_agg(jsonb_build_object(
        'name', b.name, 'area', b.area, 'created', b.created_at,
        'subs', (select count(*) from public.subscribers s where s.business_id = b.id and s.active and s.status <> 'pending' and s.cut_at is null),
        'bills', (select count(*) from public.bills x where x.business_id = b.id),
        'collected', (select coalesce(sum(p.amount), 0) from public.payments p join public.bills x on x.id = p.bill_id where x.business_id = b.id),
        'last', (select max(x.created_at) from public.bills x where x.business_id = b.id)
      ) order by b.created_at), '[]'::jsonb) from public.businesses b)
  ) end;
$$;
revoke all on function public.admin_stats() from public, anon;
grant execute on function public.admin_stats() to authenticated;

-- ---- Part 3: consent-based support access ---------------------------------------------------
create table if not exists public.admin_pubkeys (
  admin_id uuid primary key references auth.users(id) on delete cascade,
  pub text not null,
  updated_at timestamptz not null default now()
);
alter table public.admin_pubkeys enable row level security;
revoke all on public.admin_pubkeys from anon, authenticated;
grant select on public.admin_pubkeys to authenticated;
grant insert (admin_id, pub), update (pub, updated_at) on public.admin_pubkeys to authenticated;
drop policy if exists adminkey_read on public.admin_pubkeys;
create policy adminkey_read on public.admin_pubkeys for select to authenticated using (true);
drop policy if exists adminkey_write on public.admin_pubkeys;
create policy adminkey_write on public.admin_pubkeys for insert to authenticated with check (admin_id = (select auth.uid()) and private.is_admin());
drop policy if exists adminkey_update on public.admin_pubkeys;
create policy adminkey_update on public.admin_pubkeys for update to authenticated using (admin_id = (select auth.uid()) and private.is_admin()) with check (admin_id = (select auth.uid()));

create table if not exists public.support_grants (
  business_id uuid not null references public.businesses(id) on delete cascade,
  admin_id uuid not null references auth.users(id) on delete cascade,
  wbk text not null,
  granted_at timestamptz not null default now(),
  primary key (business_id, admin_id)
);
alter table public.support_grants enable row level security;
revoke all on public.support_grants from anon, authenticated;
grant select, delete on public.support_grants to authenticated;
grant insert (business_id, admin_id, wbk) on public.support_grants to authenticated;
drop policy if exists grant_owner on public.support_grants;
create policy grant_owner on public.support_grants for all to authenticated
  using (private.is_business_owner(business_id))
  with check (private.is_business_owner(business_id) and admin_id in (select admin_id from public.admin_pubkeys));
drop policy if exists grant_admin_read on public.support_grants;
create policy grant_admin_read on public.support_grants for select to authenticated
  using (admin_id = (select auth.uid()) and private.is_admin());

create table if not exists public.support_access_log (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  admin_id uuid not null,
  at timestamptz not null default now()
);
alter table public.support_access_log enable row level security;
revoke all on public.support_access_log from anon, authenticated;
grant select on public.support_access_log to authenticated;
drop policy if exists log_owner_read on public.support_access_log;
create policy log_owner_read on public.support_access_log for select to authenticated using (private.is_business_owner(business_id));
drop policy if exists log_admin_read on public.support_access_log;
create policy log_admin_read on public.support_access_log for select to authenticated using (admin_id = (select auth.uid()));

-- Admin reads a granted account. Checks the grant, records the access, and returns only
-- ciphertext plus the sealed business key — the server still cannot read anything.
create or replace function public.admin_view_business(p_business uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g public.support_grants%rowtype;
begin
  if not private.is_admin() then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into g from public.support_grants where business_id = p_business and admin_id = (select auth.uid());
  if not found then raise exception 'no_grant' using errcode = '42501'; end if;
  insert into public.support_access_log (business_id, admin_id) values (p_business, (select auth.uid()));
  return jsonb_build_object(
    'wbk', g.wbk,
    'business', (select to_jsonb(b) from public.businesses b where b.id = p_business),
    'subscribers', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'enc', s.enc, 'wk', s.wk, 'oenc', s.oenc,
      'amps', s.amps, 'billing_type', s.billing_type, 'status', s.status, 'active', s.active, 'cut_at', s.cut_at) order by s.created_at)
      from public.subscribers s where s.business_id = p_business), '[]'::jsonb),
    'bills', coalesce((select jsonb_agg(to_jsonb(x) order by x.month desc) from public.bills x where x.business_id = p_business), '[]'::jsonb)
  );
end $$;
revoke all on function public.admin_view_business(uuid) from public, anon;
grant execute on function public.admin_view_business(uuid) to authenticated;
