-- =====================================================================
-- VaultLedger Production PostgreSQL / Supabase Schema
-- Double-entry integer-paise ledger with Row-Level Security (RLS)
-- =====================================================================

create extension if not exists "pgcrypto";

-- 1. Profiles (mapped 1:1 to auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  phone text,
  avatar_color text default '#10b981',
  app_pin_hash text,
  vault_pin_hash text,
  created_at timestamptz not null default now()
);

-- 2. Entities (Unlimited Companies, Trips, Personal, Secret Vaults)
create table if not exists public.entities (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  entity_type text not null check (entity_type in ('company', 'trip', 'personal', 'vault')),
  icon text not null default '🏢',
  color text not null default '#10b981',
  currency text not null default 'INR',
  budget_paise bigint not null default 0,
  is_secret boolean not null default false,
  is_archived boolean not null default false,
  notes text default '',
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

-- 3. Entity Members & Roles (Strictly scopes access)
create table if not exists public.entity_members (
  entity_id uuid not null references public.entities(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('owner', 'partner', 'member', 'viewer')),
  joined_at timestamptz not null default now(),
  primary key (entity_id, user_id)
);

-- 4. Transactions (Integer Paise — zero floating-point drift)
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  entity_id uuid not null references public.entities(id) on delete cascade,
  linked_entity_id uuid references public.entities(id) on delete set null,
  linked_tx_id uuid references public.transactions(id) on delete set null,
  tx_type text not null check (tx_type in (
    'expense', 'cash_transfer', 'repayment', 'income',
    'capital_in', 'drawing', 'inter_entity'
  )),
  title text not null,
  amount_paise bigint not null check (amount_paise >= 0),
  payment_mode text not null check (payment_mode in ('cash', 'bank', 'upi', 'card', 'petty_cash')),
  category text default 'General',
  where_spent text default '',
  tx_date date not null default current_date,
  split_mode text check (split_mode in ('equal', 'exact', 'percent', 'shares', 'adjustment', 'itemized')),
  from_user_id uuid references public.profiles(id),
  to_user_id uuid references public.profiles(id),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'disputed')),
  confirmed_by uuid[] not null default '{}',
  receipt_path text,
  notes text default '',
  is_deleted boolean not null default false,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Multi-Payer Breakdown (Supports Splitwise "paid by multiple people")
create table if not exists public.transaction_payers (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.transactions(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  paid_paise bigint not null check (paid_paise >= 0)
);

-- 6. Split Shares (Exact owed amount per member in integer paise)
create table if not exists public.transaction_splits (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.transactions(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  share_paise bigint not null check (share_paise >= 0),
  meta_value numeric(12, 4) -- stores %, ratio, or adjustment used
);

-- 7. Immutable Audit Log (Tracks every create, edit, confirm, soft-delete)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  entity_id uuid references public.entities(id) on delete set null,
  transaction_id uuid references public.transactions(id) on delete set null,
  actor_id uuid not null references public.profiles(id),
  action text not null check (action in ('create', 'update', 'delete', 'restore', 'confirm', 'dispute', 'month_lock')),
  diff_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 8. Monthly Reconciliation Sign-off Locks
create table if not exists public.month_locks (
  entity_id uuid not null references public.entities(id) on delete cascade,
  month_key text not null check (month_key ~ '^\d{4}-\d{2}$'),
  locked_by uuid not null references public.profiles(id),
  locked_at timestamptz not null default now(),
  primary key (entity_id, month_key)
);

-- =====================================================================
-- Row-Level Security (RLS) — Users strictly see ONLY their own entities
-- =====================================================================
alter table public.entities enable row level security;
alter table public.entity_members enable row level security;
alter table public.transactions enable row level security;
alter table public.transaction_payers enable row level security;
alter table public.transaction_splits enable row level security;
alter table public.audit_logs enable row level security;

create policy "Members view own entities"
  on public.entities for select
  using (exists (
    select 1 from public.entity_members m
    where m.entity_id = entities.id and m.user_id = auth.uid()
  ));

create policy "Owners update own entities"
  on public.entities for update
  using (exists (
    select 1 from public.entity_members m
    where m.entity_id = entities.id and m.user_id = auth.uid() and m.role in ('owner', 'partner')
  ));

create policy "Members read entity transactions"
  on public.transactions for select
  using (exists (
    select 1 from public.entity_members m
    where m.entity_id = transactions.entity_id and m.user_id = auth.uid()
  ));

create policy "Editors insert entity transactions"
  on public.transactions for insert
  with check (exists (
    select 1 from public.entity_members m
    where m.entity_id = transactions.entity_id and m.user_id = auth.uid() and m.role in ('owner', 'partner', 'member')
  ));

create policy "Members read audit logs"
  on public.audit_logs for select
  using (exists (
    select 1 from public.entity_members m
    where m.entity_id = audit_logs.entity_id and m.user_id = auth.uid()
  ));
