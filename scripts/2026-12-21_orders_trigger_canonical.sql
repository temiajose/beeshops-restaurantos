-- ============================================================
-- Canonical orders triggers (applied to production 2026-12-21)
--
-- Supersedes every earlier recalculate_order_total definition in
-- scripts/security_fixes.sql and the 2026-11-0x manager scripts.
--
-- Rules:
--   * billable item = not voided/cancelled and not return_accepted
--   * amount        = order_items.total_price (already includes extra_charge)
--   * no auto-delivery on payment: kitchen/bar/griller stations own item status
-- ============================================================

create or replace function public.recalculate_order_total()
returns trigger
language plpgsql
set search_path = public
as $function$
declare
  real_total numeric;
begin
  if new.status = 'paid' and (old.status is distinct from 'paid') then
    select coalesce(sum(total_price), 0) into real_total
      from order_items
     where order_id = new.id
       and (status is null or status not in ('voided', 'cancelled'))
       and coalesce(return_accepted, false) = false;
    if abs(real_total - new.total_amount) > 1 then
      new.total_amount := real_total;
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists verify_order_total on public.orders;
create trigger verify_order_total
  before update on public.orders
  for each row execute function public.recalculate_order_total();

-- Stations accept/ready/deliver items themselves; paying must not skip them.
drop trigger if exists auto_deliver_on_payment on public.orders;
