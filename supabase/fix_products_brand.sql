-- Add product fields expected by the StoreWise dashboard.
alter table public.products
  add column if not exists brand text,
  add column if not exists low_stock_threshold numeric(12,3) not null default 0
    check (low_stock_threshold >= 0),
  add column if not exists purchase_price numeric(12,2) not null default 0
    check (purchase_price >= 0),
  add column if not exists selling_price numeric(12,2) not null default 0
    check (selling_price >= 0),
  add column if not exists sku text,
  add column if not exists expiry_date date,
  add column if not exists archived_at timestamptz;

-- Refresh PostgREST's cached table definition so the new column is recognized.
notify pgrst, 'reload schema';
