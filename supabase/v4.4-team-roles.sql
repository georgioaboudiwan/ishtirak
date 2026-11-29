alter table public.collectors
  add column if not exists can_collect boolean not null default true,
  add column if not exists can_read boolean not null default false;
alter table public.collectors drop constraint if exists collectors_role_chk;
alter table public.collectors add constraint collectors_role_chk check (can_collect or can_read);
grant select (can_collect, can_read), insert (can_collect, can_read), update (can_collect, can_read) on public.collectors to authenticated;

alter table public.readings add column if not exists read_by uuid references public.collectors(id) on delete set null;
grant select (read_by) on public.readings to authenticated;

create or replace function private.is_collector(p_business uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.collector_access a join public.collectors c on c.id = a.collector_id
    where a.user_id = (select auth.uid()) and c.business_id = p_business and c.active and c.can_collect);
$$;

create or replace function private.is_reader(p_business uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.collector_access a join public.collectors c on c.id = a.collector_id
    where a.user_id = (select auth.uid()) and c.business_id = p_business and c.active and c.can_read);
$$;

create or replace function private.reads_meter_path(p_name text)
returns boolean language sql stable security definer set search_path to '' as $$
  select p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/\d{4}-\d{2}\.bin$'
    and exists (select 1 from public.subscribers s
      where s.business_id::text = split_part(p_name, '/', 1) and s.id::text = split_part(p_name, '/', 2)
        and private.is_reader(s.business_id));
$$;

create or replace function private.stamp_reading()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  new.read_by := private.my_collector_id((select s.business_id from public.subscribers s where s.id = new.subscriber_id));
  return new;
end $$;
drop trigger if exists readings_stamp on public.readings;
create trigger readings_stamp before insert or update of value on public.readings for each row execute function private.stamp_reading();

create or replace function public.collector_subscribers(p_business uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if private.my_collector_id(p_business) is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id, 'business_id', s.business_id, 'enc', s.enc, 'wk', s.wk, 'oenc', s.oenc, 'amps', s.amps,
    'billing_type', s.billing_type, 'active', s.active, 'status', s.status, 'initial_reading', s.initial_reading
  ) order by s.created_at), '[]'::jsonb)
  from public.subscribers s where s.business_id = p_business and s.status <> 'pending');
end $$;

create or replace function public.my_collector_roles()
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'business_id', c.business_id, 'name_enc', c.name_enc, 'wbk', c.wbk,
    'can_collect', c.can_collect, 'can_read', c.can_read,
    'business', jsonb_build_object('id', b.id, 'name', b.name, 'phone', b.phone, 'area', b.area, 'lbp_rate', b.lbp_rate)
  ) order by c.created_at), '[]'::jsonb)
  from public.collector_access a
  join public.collectors c on c.id = a.collector_id and c.active
  join public.businesses b on b.id = c.business_id
  where a.user_id = (select auth.uid());
$$;

create or replace function public.reader_readings(p_business uuid, p_month date)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not private.is_reader(p_business) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'subscriber_id', x.subscriber_id, 'month', x.month, 'value', x.value, 'photo', x.photo, 'read_by', x.read_by)), '[]'::jsonb)
      from (select r.*, row_number() over (partition by r.subscriber_id order by r.month desc) n
        from public.readings r join public.subscribers s on s.id = r.subscriber_id
        where s.business_id = p_business and r.month <= p_month) x where x.n <= 3),
    'billed', (select coalesce(jsonb_agg(b.subscriber_id), '[]'::jsonb) from public.bills b where b.business_id = p_business and b.month = p_month));
end $$;

create or replace function public.save_readings(p_business uuid, p_month date, p_values jsonb, p_photos uuid[] default '{}')
returns jsonb language plpgsql security definer set search_path to '' as $$
declare k text; v numeric; n int := 0; locked jsonb := '[]'::jsonb; sid uuid;
begin
  if not private.is_reader(p_business) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_month <> date_trunc('month', p_month)::date or p_month > date_trunc('month', now() at time zone 'Asia/Beirut')::date then
    raise exception 'bad_month' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_values, '{}'::jsonb)) <> 'object' or (select count(*) from jsonb_object_keys(coalesce(p_values, '{}'::jsonb))) > 2000 then
    raise exception 'bad_values' using errcode = '22023';
  end if;
  for k in select jsonb_object_keys(coalesce(p_values, '{}'::jsonb)) union select unnest(coalesce(p_photos, '{}'))::text loop
    sid := k::uuid;
    if not exists (select 1 from public.subscribers s where s.id = sid and s.business_id = p_business and s.status <> 'pending' and s.billing_type = 'metered') then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
    if exists (select 1 from public.bills b where b.subscriber_id = sid and b.month = p_month) then
      locked := locked || to_jsonb(sid); continue;
    end if;
    if p_values ? k then
      v := (p_values ->> k)::numeric;
      if v is null or v < 0 or v >= 1e9 then raise exception 'bad_values' using errcode = '22023'; end if;
      insert into public.readings (subscriber_id, month, value, photo) values (sid, p_month, round(v, 2), sid = any(coalesce(p_photos, '{}')))
      on conflict (subscriber_id, month) do update set value = excluded.value, photo = public.readings.photo or excluded.photo;
      n := n + 1;
    elsif sid = any(coalesce(p_photos, '{}')) then
      update public.readings set photo = true where subscriber_id = sid and month = p_month;
    end if;
  end loop;
  return jsonb_build_object('saved', n, 'locked', locked);
end $$;

revoke all on function public.reader_readings(uuid, date) from public, anon;
revoke all on function public.save_readings(uuid, date, jsonb, uuid[]) from public, anon;
grant execute on function public.reader_readings(uuid, date) to authenticated;
grant execute on function public.save_readings(uuid, date, jsonb, uuid[]) to authenticated;

drop policy if exists meters_reader_read on storage.objects;
drop policy if exists meters_reader_insert on storage.objects;
drop policy if exists meters_reader_update on storage.objects;
create policy meters_reader_read on storage.objects for select to authenticated using (bucket_id = 'meters' and private.reads_meter_path(name));
create policy meters_reader_insert on storage.objects for insert to authenticated with check (bucket_id = 'meters' and private.reads_meter_path(name));
create policy meters_reader_update on storage.objects for update to authenticated using (bucket_id = 'meters' and private.reads_meter_path(name)) with check (bucket_id = 'meters' and private.reads_meter_path(name));

alter table public.collectors add column if not exists salary numeric(12,2) check (salary is null or (salary >= 0 and salary < 1000000));
grant select (salary), insert (salary), update (salary) on public.collectors to authenticated;
alter table public.expenses add column if not exists collector_id uuid references public.collectors(id) on delete set null;
grant select (collector_id), insert (collector_id), update (collector_id) on public.expenses to authenticated;
create or replace function private.guard_expense_member()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.collector_id is not null and not exists (select 1 from public.collectors c where c.id = new.collector_id and c.business_id = new.business_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists expenses_member_guard on public.expenses;
create trigger expenses_member_guard before insert or update of collector_id, business_id on public.expenses for each row execute function private.guard_expense_member();
