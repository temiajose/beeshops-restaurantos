-- Full RLS audit fix: PIN sessions use anon Supabase role (no auth JWT).
-- Adds missing anon CRUD policies for operational tables.
-- Keeps profiles write-protected.

do $$
declare
  t text;
  full_tables text[] := array[
    'bar_issue_log','inventory_log','service_log',
    'period_closes','period_stock_counts',
    'menu_items','suppliers','table_categories',
    'reservations','audit_log','kitchen_fridge_log',
    'void_log','till_sessions','store_requests',
    'debtors','void_requests','zone_assignments',
    'tables','attendance','purchase_orders'
  ];
begin
  foreach t in array full_tables loop
    if not exists (select 1 from pg_policies where schemaname='public' and tablename=t and policyname='anon_select_'||t) then
      execute format('create policy %I on public.%I for select to anon using (true)', 'anon_select_'||t, t);
    end if;
    if not exists (select 1 from pg_policies where schemaname='public' and tablename=t and policyname='anon_insert_'||t) then
      execute format('create policy %I on public.%I for insert to anon with check (true)', 'anon_insert_'||t, t);
    end if;
    if not exists (select 1 from pg_policies where schemaname='public' and tablename=t and policyname='anon_update_'||t) then
      execute format('create policy %I on public.%I for update to anon using (true)', 'anon_update_'||t, t);
    end if;
    if not exists (select 1 from pg_policies where schemaname='public' and tablename=t and policyname='anon_delete_'||t) then
      execute format('create policy %I on public.%I for delete to anon using (true)', 'anon_delete_'||t, t);
    end if;
  end loop;
end $$;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='push_subscriptions' and policyname='anon_select_push_subscriptions') then
    create policy anon_select_push_subscriptions on public.push_subscriptions for select to anon using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='push_subscriptions' and policyname='anon_insert_push_subscriptions') then
    create policy anon_insert_push_subscriptions on public.push_subscriptions for insert to anon with check (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='push_subscriptions' and policyname='anon_update_push_subscriptions') then
    create policy anon_update_push_subscriptions on public.push_subscriptions for update to anon using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='push_subscriptions' and policyname='anon_delete_push_subscriptions') then
    create policy anon_delete_push_subscriptions on public.push_subscriptions for delete to anon using (true);
  end if;
end $$;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='locations' and policyname='anon_select_locations') then
    create policy anon_select_locations on public.locations for select to anon using (true);
  end if;
end $$;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='service_ratings' and policyname='anon_select_service_ratings') then
    create policy anon_select_service_ratings on public.service_ratings for select to anon using (true);
  end if;
end $$;
