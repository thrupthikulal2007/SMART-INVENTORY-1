-- StoreWise Migration 002: Native 'credit' (Udhar) payment support + Khata Ledger tables
-- Safe to run on an existing StoreWise Supabase project (idempotent).

-- 1. Allow 'credit' in public.sales.payment_method
do $$
begin
  if exists (
    select 1 from information_schema.table_constraints
    where table_schema = 'public'
      and table_name = 'sales'
      and constraint_name = 'sales_payment_method_check'
  ) then
    alter table public.sales drop constraint sales_payment_method_check;
  end if;
end $$;

alter table public.sales
  add constraint sales_payment_method_check
  check (payment_method in ('cash', 'UPI', 'card', 'credit'));

-- 2. Create public.khata_ledger (cloud-synced Udhar book)
create table if not exists public.khata_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  sale_id uuid references public.sales(id) on delete set null,
  bill_number text not null,
  customer_name text not null,
  customer_phone text,
  total_amount numeric(14,2) not null check (total_amount >= 0),
  paid_amount numeric(14,2) not null default 0 check (paid_amount >= 0),
  due_amount numeric(14,2) not null check (due_amount >= 0),
  items_summary text,
  credit_date timestamptz not null default now(),
  last_paid_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists khata_ledger_user_due_idx
  on public.khata_ledger(user_id, due_amount desc, credit_date asc);

alter table public.khata_ledger enable row level security;

drop policy if exists "Own khata ledger" on public.khata_ledger;
create policy "Own khata ledger"
  on public.khata_ledger for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, insert, update, delete on public.khata_ledger to authenticated;
revoke all on public.khata_ledger from anon;

-- 3. Create public.khata_payments (tracks exact date each Udhar payment was collected)
create table if not exists public.khata_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  khata_id uuid not null references public.khata_ledger(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  payment_method text not null default 'cash' check (payment_method in ('cash', 'UPI', 'card')),
  paid_at timestamptz not null default now()
);

create index if not exists khata_payments_user_date_idx
  on public.khata_payments(user_id, paid_at desc);

alter table public.khata_payments enable row level security;

drop policy if exists "Own khata payments" on public.khata_payments;
create policy "Own khata payments"
  on public.khata_payments for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.khata_ledger k
      where k.id = khata_id
        and k.user_id = (select auth.uid())
    )
  );

grant select, insert on public.khata_payments to authenticated;
revoke all on public.khata_payments from anon;

notify pgrst, 'reload schema';
