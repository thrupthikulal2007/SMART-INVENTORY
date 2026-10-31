
-- StoreWise: additional inventory and business tables
-- Requires the initial schema.sql to have run successfully.

-- Product batches: separate expiry dates and quantities
create table if not exists public.product_batches (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid()
        references auth.users(id) on delete cascade,
    product_id uuid not null
        references public.products(id) on delete restrict,
    batch_code text,
    quantity numeric(14,3) not null default 0
        check (quantity >= 0),
    purchase_price numeric(14,2) not null default 0
        check (purchase_price >= 0),
    expiry_date date,
    received_at timestamptz not null default now(),
    created_at timestamptz not null default now()
);

-- Shop settings
create table if not exists public.shop_settings (
    user_id uuid primary key references auth.users(id) on delete cascade,
    shop_name text not null,
    contact text,
    language text not null default 'en'
        check (language in ('en', 'kn')),
    theme text not null default 'light'
        check (theme in ('light', 'dark')),
    tax_rate numeric(7,3) not null default 0
        check (tax_rate >= 0),
    prices_include_tax boolean not null default false,
    default_currency text not null default 'INR',
    updated_at timestamptz not null default now()
);

-- Purchase orders
create table if not exists public.purchase_orders (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid()
        references auth.users(id) on delete cascade,
    order_number text not null,
    supplier_name text,
    status text not null default 'draft'
        check (status in (
            'draft', 'ordered', 'partially_received',
            'received', 'cancelled'
        )),
    order_date date not null default current_date,
    expected_date date,
    notes text,
    created_at timestamptz not null default now(),
    unique (user_id, order_number)
);

create table if not exists public.purchase_order_items (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid()
        references auth.users(id) on delete cascade,
    purchase_order_id uuid not null
        references public.purchase_orders(id) on delete restrict,
    product_id uuid not null
        references public.products(id) on delete restrict,
    quantity_ordered numeric(14,3) not null
        check (quantity_ordered > 0),
    quantity_received numeric(14,3) not null default 0
        check (quantity_received >= 0),
    unit_cost numeric(14,2) not null
        check (unit_cost >= 0),
    expiry_date date,
    check (quantity_received <= quantity_ordered)
);

-- Sales and bills
create table if not exists public.sales (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid()
        references auth.users(id) on delete cascade,
    bill_number text not null,
    sale_date timestamptz not null default now(),
    subtotal numeric(14,2) not null default 0,
    discount_amount numeric(14,2) not null default 0,
    tax_amount numeric(14,2) not null default 0,
    total_amount numeric(14,2) not null default 0,
    payment_method text not null
        check (payment_method in ('cash', 'UPI', 'card')),
    status text not null default 'completed'
        check (status in ('completed', 'cancelled', 'partially_returned', 'returned')),
    created_at timestamptz not null default now(),
    unique (user_id, bill_number)
);

create table if not exists public.sale_items (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid()
        references auth.users(id) on delete cascade,
    sale_id uuid not null
        references public.sales(id) on delete restrict,
    product_id uuid not null
        references public.products(id) on delete restrict,
    batch_id uuid references public.product_batches(id) on delete restrict,
    product_name text not null,
    quantity numeric(14,3) not null
        check (quantity > 0),
    unit text not null,
    selling_price numeric(14,2) not null
        check (selling_price >= 0),
    unit_cost numeric(14,2) not null
        check (unit_cost >= 0),
    discount_amount numeric(14,2) not null default 0,
    tax_amount numeric(14,2) not null default 0,
    line_total numeric(14,2) not null
        check (line_total >= 0)
);

-- Full and partial returns
create table if not exists public.sale_returns (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid()
        references auth.users(id) on delete cascade,
    sale_id uuid not null
        references public.sales(id) on delete restrict,
    return_date timestamptz not null default now(),
    reason text not null,
    refund_amount numeric(14,2) not null default 0
        check (refund_amount >= 0),
    created_at timestamptz not null default now()
);

create table if not exists public.sale_return_items (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid()
        references auth.users(id) on delete cascade,
    return_id uuid not null
        references public.sale_returns(id) on delete restrict,
    sale_item_id uuid not null
        references public.sale_items(id) on delete restrict,
    quantity numeric(14,3) not null
        check (quantity > 0),
    restockable boolean not null default false
);

-- In-app notification records
create table if not exists public.notifications (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid()
        references auth.users(id) on delete cascade,
    notification_type text not null,
    title text not null,
    message text not null,
    is_read boolean not null default false,
    related_product_id uuid
        references public.products(id) on delete set null,
    created_at timestamptz not null default now()
);

-- Enable row-level security on every new table.
alter table public.product_batches enable row level security;
alter table public.shop_settings enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.purchase_order_items enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.sale_returns enable row level security;
alter table public.sale_return_items enable row level security;
alter table public.notifications enable row level security;

-- Shopkeepers can access only their own records.
create policy "Own batches"
on public.product_batches for all to authenticated
using (user_id = (select auth.uid()))
with check (
    user_id = (select auth.uid())
    and exists (
        select 1 from public.products p
        where p.id = product_id
          and p.user_id = (select auth.uid())
    )
);

create policy "Own shop settings"
on public.shop_settings for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy "Own purchase orders"
on public.purchase_orders for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy "Own purchase order items"
on public.purchase_order_items for all to authenticated
using (user_id = (select auth.uid()))
with check (
    user_id = (select auth.uid())
    and exists (
        select 1 from public.purchase_orders o
        where o.id = purchase_order_id
          and o.user_id = (select auth.uid())
    )
    and exists (
        select 1 from public.products p
        where p.id = product_id
          and p.user_id = (select auth.uid())
    )
);

create policy "Own sales"
on public.sales for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy "Own sale items"
on public.sale_items for all to authenticated
using (user_id = (select auth.uid()))
with check (
    user_id = (select auth.uid())
    and exists (
        select 1 from public.sales s
        where s.id = sale_id
          and s.user_id = (select auth.uid())
    )
    and exists (
        select 1 from public.products p
        where p.id = product_id
          and p.user_id = (select auth.uid())
    )
);

create policy "Own returns"
on public.sale_returns for all to authenticated
using (user_id = (select auth.uid()))
with check (
    user_id = (select auth.uid())
    and exists (
        select 1 from public.sales s
        where s.id = sale_id
          and s.user_id = (select auth.uid())
    )
);

create policy "Own return items"
on public.sale_return_items for all to authenticated
using (user_id = (select auth.uid()))
with check (
    user_id = (select auth.uid())
    and exists (
        select 1
        from public.sale_returns r
        join public.sale_items i on i.id = sale_item_id
        where r.id = return_id
          and r.user_id = (select auth.uid())
          and i.user_id = (select auth.uid())
    )
);

create policy "Own notifications"
on public.notifications for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

-- Helpful indexes
create index if not exists batches_user_product_idx
on public.product_batches(user_id, product_id);

create index if not exists batches_expiry_idx
on public.product_batches(user_id, expiry_date);

create index if not exists sales_user_date_idx
on public.sales(user_id, sale_date desc);

create index if not exists sale_items_sale_idx
on public.sale_items(sale_id);

create index if not exists orders_user_date_idx
on public.purchase_orders(user_id, order_date desc);

create index if not exists notifications_user_date_idx
on public.notifications(user_id, created_at desc);
