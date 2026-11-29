-- 4.2: several generators per owner, Whish / OMT numbers, all-generators overview

-- One owner can now run up to 20 generators.
alter table public.businesses drop constraint if exists businesses_owner_id_key;
create index if not exists businesses_owner on public.businesses (owner_id, created_at);

create or replace function private.biz_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.businesses where owner_id = new.owner_id) >= 20 then
    raise exception 'too_many_requests' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists biz_limit on public.businesses;
create trigger biz_limit before insert on public.businesses for each row execute function private.biz_limit();

-- Numbers subscribers send money to.
alter table public.businesses add column if not exists pay_whish text check (pay_whish is null or pay_whish ~ '^\+?[0-9 ]{6,20}$');
alter table public.businesses add column if not exists pay_omt text check (pay_omt is null or pay_omt ~ '^\+?[0-9 ]{6,20}$');
grant insert (pay_whish, pay_omt), update (pay_whish, pay_omt) on public.businesses to authenticated;
grant select (pay_whish, pay_omt) on public.businesses to authenticated;

-- 'business' stays the first generator so older app versions keep working.
create or replace function public.app_context() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'business', (select to_jsonb(b) from public.businesses b where b.owner_id = (select auth.uid()) order by b.created_at limit 1),
    'businesses', coalesce((select jsonb_agg(to_jsonb(b) order by b.created_at) from public.businesses b where b.owner_id = (select auth.uid())), '[]'::jsonb),
    'subscriptions', public.my_subscriptions(),
    'roles', public.my_collector_roles(),
    'admin', private.is_admin()
  );
$$;

create or replace function public.my_subscriptions() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id, 'business_id', s.business_id, 'status', s.status, 'enc', s.enc, 'amps', s.amps,
    'billing_type', s.billing_type, 'active', s.active, 'cut_at', s.cut_at,
    'business', jsonb_build_object('name', b.name, 'phone', b.phone, 'area', b.area, 'lbp_rate', b.lbp_rate,
      'pay_whish', b.pay_whish, 'pay_omt', b.pay_omt)
  ) order by s.created_at), '[]'::jsonb)
  from public.subscriber_access a
  join public.subscribers s on s.id = a.subscriber_id
  join public.businesses b on b.id = s.business_id
  where a.user_id = (select auth.uid());
$$;

-- One row per generator the caller owns, for the given month.
create or replace function public.owner_overview(p_month date) returns jsonb
language sql stable security definer set search_path = '' as $$
  with m as (select date_trunc('month', p_month)::date as d),
  biz as (select * from public.businesses where owner_id = (select auth.uid()))
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', z.id, 'name', z.name, 'area', z.area, 'capacity_amps', z.capacity_amps,
    'subs', (select count(*) from public.subscribers s where s.business_id = z.id and s.active and s.status <> 'pending' and s.cut_at is null),
    'amps', (select coalesce(sum(s.amps), 0) from public.subscribers s where s.business_id = z.id and s.active and s.status <> 'pending' and s.cut_at is null),
    'billed', (select coalesce(sum(b.amount), 0) from public.bills b where b.business_id = z.id and b.month = (select d from m)),
    'collected', (select coalesce(sum(b.paid_amount), 0) from public.bills b where b.business_id = z.id and b.month = (select d from m)),
    'bills', (select count(*) from public.bills b where b.business_id = z.id and b.month = (select d from m)),
    'open_total', (select coalesce(sum(b.amount - b.paid_amount), 0) from public.bills b where b.business_id = z.id and b.status <> 'paid'),
    'open_count', (select count(distinct b.subscriber_id) from public.bills b where b.business_id = z.id and b.status <> 'paid'),
    'costs', (select coalesce(sum(e.amount), 0) from public.expenses e where e.business_id = z.id and e.day >= (select d from m) and e.day < (select d from m) + interval '1 month'),
    'liters', (select coalesce(sum(e.liters), 0) from public.expenses e where e.business_id = z.id and e.kind = 'diesel' and e.day >= (select d from m) and e.day < (select d from m) + interval '1 month'),
    'kwh', (select coalesce(sum(b.kwh), 0) from public.bills b where b.business_id = z.id and b.month = (select d from m)),
    'claims', (select count(*) from public.payment_claims c where c.business_id = z.id and c.status = 'pending'),
    'requests', (select count(*) from public.sub_requests r where r.business_id = z.id and r.status = 'pending')
  ) order by z.created_at), '[]'::jsonb)
  from biz z;
$$;
revoke all on function public.owner_overview(date) from public, anon;
grant execute on function public.owner_overview(date) to authenticated;
