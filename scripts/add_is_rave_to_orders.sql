-- Add rave flag to orders so accounting can split rave vs non-rave sales.
-- Run in Supabase SQL Editor.

alter table public.orders
  add column if not exists is_rave boolean not null default false;

comment on column public.orders.is_rave is
  'True when order was created while rave mode was active; used for rave-day accounting split.';

-- Optional: backfill nothing (historical orders remain non-rave).
select 'is_rave column ready' as status;
