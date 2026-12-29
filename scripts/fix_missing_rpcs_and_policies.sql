-- Fix missing RPCs / permissions causing silent failures.
-- Run in Supabase SQL Editor.

-- 1) free_orphaned_tables: called by Executive + Management dashboards.
--    Frees tables marked occupied but with no open order.
create or replace function public.free_orphaned_tables()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.tables t
     set status = 'available'
   where t.status = 'occupied'
     and not exists (
       select 1 from public.orders o
        where o.table_id = t.id
          and o.status = 'open'
     );
end;
$$;

revoke all on function public.free_orphaned_tables() from public;
grant execute on function public.free_orphaned_tables() to anon, authenticated;

-- 2) approve_store_request: ensure it exists and is callable by anon (PIN sessions).
--    (Frontend now also has an API fallback, but keep RPC healthy.)
drop function if exists public.approve_store_request(uuid, text) cascade;
create or replace function public.approve_store_request(
  req_id uuid,
  approver_name text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  rec public.store_requests;
  caller_role text;
begin
  if auth.uid() is not null then
    select role into caller_role from public.profiles where id = auth.uid() limit 1;
    if caller_role is null
       or caller_role not in ('owner', 'general_manager', 'manager', 'admin', 'supervisor') then
      return json_build_object('status', 'forbidden');
    end if;
  end if;

  select * into rec
    from public.store_requests
   where id = req_id
     for update;

  if not found then
    return json_build_object('status', 'not_found');
  end if;

  if rec.status <> 'pending' then
    return json_build_object('status', rec.status);
  end if;

  update public.store_requests
     set status = 'approved',
         approved_by_name = coalesce(approver_name, 'Manager'),
         resolved_at = now()
   where id = req_id;

  if rec.inventory_id is not null then
    update public.inventory
       set current_stock = current_stock - rec.quantity
     where id = rec.inventory_id;
  end if;

  return json_build_object('status', 'approved');
end;
$$;

revoke all on function public.approve_store_request(uuid, text) from public;
grant execute on function public.approve_store_request(uuid, text) to anon, authenticated;

-- 3) RLS for menu_item_zone_prices (PIN users are anon at Supabase level).
alter table public.menu_item_zone_prices enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where tablename='menu_item_zone_prices' and policyname='anon_select_menu_item_zone_prices') then
    create policy "anon_select_menu_item_zone_prices" on public.menu_item_zone_prices for select to anon using (true);
  end if;
  if not exists (select 1 from pg_policies where tablename='menu_item_zone_prices' and policyname='anon_insert_menu_item_zone_prices') then
    create policy "anon_insert_menu_item_zone_prices" on public.menu_item_zone_prices for insert to anon with check (true);
  end if;
  if not exists (select 1 from pg_policies where tablename='menu_item_zone_prices' and policyname='anon_update_menu_item_zone_prices') then
    create policy "anon_update_menu_item_zone_prices" on public.menu_item_zone_prices for update to anon using (true);
  end if;
end $$;

select 'ok' as status;
