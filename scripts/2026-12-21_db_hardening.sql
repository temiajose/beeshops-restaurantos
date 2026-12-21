-- ============================================================
-- DB hardening applied to production on 2026-12-21
-- Project: qdibeyhdrcrddckouqmc (Beeshop's Place)
-- Run in the Supabase SQL Editor (needs the postgres role).
--
-- Already applied to the live database; this file is the record
-- so the changes can be reproduced. A schema backup was taken
-- with pg_dump before applying.
-- ============================================================

-- ── 1. PIN storage: migrate plaintext PINs to bcrypt ─────────────────────
-- 32 plaintext PINs were stored in profiles.pin. PBKDF2 rows are skipped
-- (they are verified client-side until each user's next login).
update profiles
   set pin = extensions.crypt(pin, extensions.gen_salt('bf', 8))
 where pin is not null
   and pin not like '$2%'
   and pin not like 'pbkdf2:%';

-- ── 2. PIN verification RPC: bcrypt only, never return the stored PIN ────
create or replace function public.verify_pin_and_get_profile(entered_pin text)
returns json
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  staff_row profiles%rowtype;
begin
  if entered_pin is null or length(entered_pin) < 4 then
    perform pg_sleep(0.5);
    return null;
  end if;

  for staff_row in
    select * from profiles
    where is_active = true
      and pin is not null
      and pin like '$2%'
  loop
    if extensions.crypt(entered_pin, staff_row.pin) = staff_row.pin then
      return json_build_object(
        'id', staff_row.id,
        'full_name', staff_row.full_name,
        'role', staff_row.role,
        'email', staff_row.email,
        'is_active', staff_row.is_active
      );
    end if;
  end loop;

  perform pg_sleep(0.5);
  return null;
end;
$function$;

-- ── 3. profiles writes: privileged callers only ──────────────────────────
-- Previously any authenticated user could insert/update/delete any profile.
create or replace function public.is_privileged_caller()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from profiles
    where id = auth.uid()
      and role in ('owner','general_manager','executive','manager')
  );
$$;
revoke all on function public.is_privileged_caller() from public, anon;
grant execute on function public.is_privileged_caller() to authenticated;

drop policy if exists "Managers can insert profiles" on profiles;
drop policy if exists "Managers can update profiles" on profiles;
drop policy if exists "profiles_delete" on profiles;
drop policy if exists "profiles_insert" on profiles;
drop policy if exists "profiles_update" on profiles;

create policy "privileged manage profiles" on profiles
for all to authenticated
using (is_privileged_caller())
with check (is_privileged_caller());

-- Any role change (including self-escalation) needs owner/GM/exec.
create or replace function public.prevent_privileged_role_change()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  caller_role text;
begin
  if new.role = old.role then
    return new;
  end if;
  if auth.uid() is null then
    return new;
  end if;
  select role into caller_role from profiles where id = auth.uid() limit 1;
  if coalesce(caller_role, '') not in ('owner', 'general_manager', 'executive') then
    raise exception 'Only owners and general managers can change staff roles';
  end if;
  return new;
end;
$function$;

-- ── 4. SECURITY DEFINER search_path + grants ─────────────────────────────
alter function deactivate_staff(uuid) set search_path = public;
alter function reactivate_staff(uuid) set search_path = public;
alter function free_orphaned_tables() set search_path = public;

revoke execute on function deactivate_staff(uuid) from public, anon;
revoke execute on function reactivate_staff(uuid) from public, anon;
grant execute on function deactivate_staff(uuid) to authenticated;
grant execute on function reactivate_staff(uuid) to authenticated;

-- ── 5. approve_store_request ─────────────────────────────────────────────
-- See approve_store_request_rpc.sql: role check added, anon revoked.

-- ── 6. Persist split payments ────────────────────────────────────────────
-- One row per person: [{ person, total, method, change }]. Lets reports
-- recover the cash leg of a split bill.
alter table public.orders add column if not exists split_payments jsonb;

-- ── 7. payouts.paid_to ───────────────────────────────────────────────────
-- The UI records a free-text payee but the column was never created, so
-- every payouts select/insert containing it failed.
alter table public.payouts add column if not exists paid_to text;
