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

-- Flexible billing periods.
-- cycle_day: the day each billing period starts (1 = calendar month). A bill is labelled with the month its period
-- ends in: with cycle_day 15 the November bill covers 15 Oct to 14 Nov. A subscriber can have their own cycle_day.
-- prorate: charge the fixed / flat part only for the days a subscriber was connected in the period.
alter table public.businesses add column if not exists cycle_day smallint not null default 1 check (cycle_day between 1 and 28);
alter table public.businesses add column if not exists prorate boolean not null default false;
grant insert (cycle_day, prorate), update (cycle_day, prorate), select (cycle_day, prorate) on public.businesses to authenticated;

alter table public.subscribers add column if not exists cycle_day smallint check (cycle_day between 1 and 28);
alter table public.subscribers add column if not exists start_date date;
alter table public.subscribers add column if not exists end_date date;
alter table public.subscribers drop constraint if exists subscribers_dates_order;
alter table public.subscribers add constraint subscribers_dates_order check (end_date is null or start_date is null or end_date >= start_date);
grant insert (cycle_day, start_date, end_date), update (cycle_day, start_date, end_date), select (cycle_day, start_date, end_date) on public.subscribers to authenticated;

alter table public.bills add column if not exists period_start date;
alter table public.bills add column if not exists period_end date;
alter table public.bills add column if not exists days smallint;
alter table public.bills add column if not exists full_days smallint;
grant select (period_start, period_end, days, full_days) on public.bills to authenticated;

create or replace function public.generate_bills(p_business uuid, p_month date)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  t public.tariffs%rowtype;
  z public.businesses%rowtype;
  s record;
  v_curr numeric(12,2);
  v_prev numeric(12,2);
  v_kwh numeric(12,2);
  v_amount numeric(12,2);
  v_fixed numeric(12,2);
  v_existing public.bills%rowtype;
  v_day int; v_start date; v_end date; v_from date; v_to date; v_svc date; v_full int; v_days int; v_f numeric;
  created int := 0; updated int := 0; missing int := 0; locked int := 0; invalid int := 0; outside int := 0;
begin
  if not private.is_business_owner(p_business) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  p_month := date_trunc('month', p_month)::date;
  select * into z from public.businesses where id = p_business;
  select * into t from public.tariffs where business_id = p_business and month = p_month;
  if not found then
    raise exception 'tariff_missing' using errcode = 'P0001';
  end if;

  for s in select * from public.subscribers where business_id = p_business and status <> 'pending'
      and (active or (end_date is not null and end_date >= (p_month - interval '1 month')::date)) loop
    v_day := coalesce(s.cycle_day, z.cycle_day, 1);
    if v_day = 1 then
      v_start := p_month; v_end := (p_month + interval '1 month')::date - 1;
    else
      v_start := (p_month - interval '1 month')::date + (v_day - 1); v_end := p_month + (v_day - 2);
    end if;
    v_full := v_end - v_start + 1;
    v_svc := coalesce(s.start_date, case when z.prorate then (coalesce(s.accepted_at, s.created_at) at time zone 'Asia/Beirut')::date end);
    if (v_svc is not null and v_svc > v_end) or (s.end_date is not null and s.end_date < v_start) then outside := outside + 1; continue; end if;
    if not s.active and s.end_date is null then continue; end if;
    v_from := greatest(v_start, coalesce(v_svc, v_start));
    v_to := least(v_end, coalesce(s.end_date, v_end));
    v_days := case when z.prorate then v_to - v_from + 1 else v_full end;
    v_f := v_days::numeric / v_full;

    v_curr := null; v_prev := null; v_kwh := null;
    if s.billing_type = 'metered' then
      select value into v_curr from public.readings where subscriber_id = s.id and month = p_month;
      if v_curr is null then missing := missing + 1; continue; end if;
      select value into v_prev from public.readings where subscriber_id = s.id and month < p_month order by month desc limit 1;
      v_prev := coalesce(v_prev, s.initial_reading);
      v_kwh := v_curr - v_prev;
      if v_kwh < 0 then invalid := invalid + 1; continue; end if;
      v_fixed := s.amps * t.fixed_fee_per_amp * v_f;
      v_amount := round(v_kwh * t.kwh_price + v_fixed, 2);
    else
      v_fixed := t.flat_amp_price;
      v_amount := round(s.amps * t.flat_amp_price * v_f, 2);
    end if;

    select * into v_existing from public.bills where subscriber_id = s.id and month = p_month;
    if found then
      if v_existing.paid_amount > 0 then locked := locked + 1; continue; end if;
      update public.bills set billing_type = s.billing_type, amps = s.amps, prev_reading = v_prev, curr_reading = v_curr,
        kwh = v_kwh, kwh_price = case when s.billing_type = 'metered' then t.kwh_price end,
        fixed_fee = v_fixed, amount = v_amount + v_existing.extra,
        period_start = v_from, period_end = v_to, days = v_days, full_days = v_full
      where id = v_existing.id;
      updated := updated + 1;
    else
      insert into public.bills (business_id, subscriber_id, month, billing_type, amps, prev_reading, curr_reading, kwh, kwh_price, fixed_fee, amount,
        period_start, period_end, days, full_days)
      values (p_business, s.id, p_month, s.billing_type, s.amps, v_prev, v_curr, v_kwh,
        case when s.billing_type = 'metered' then t.kwh_price end, v_fixed, v_amount, v_from, v_to, v_days, v_full);
      created := created + 1;
    end if;
  end loop;

  return jsonb_build_object('created', created, 'updated', updated, 'missing_reading', missing, 'locked', locked, 'invalid_reading', invalid, 'outside_period', outside);
end $function$;
