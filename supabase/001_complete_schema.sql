-- StoreWise: Clean Rebuild and Complete Schema
-- This drops any mismatched existing tables and cleanly recreates the schema.

-- 0. Extensions
create extension if not exists pgcrypto;

-- Drop dependent tables in reverse order to ensure clean slate with proper data types (UUID vs integer)
drop table if exists public.sale_return_items cascade;
drop table if exists public.sale_returns cascade;
drop table if exists public.sale_items cascade;
drop table if exists public.sales cascade;
drop table if exists public.purchase_order_items cascade;
drop table if exists public.purchase_orders cascade;
drop table if exists public.notifications cascade;
drop table if exists public.product_batches cascade;
drop table if exists public.stock_movements cascade;
drop table if exists public.products cascade;
drop table if exists public.shop_settings cascade;
drop table if exists public.profiles cascade;

-- 1. Profiles Table
create table public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    full_name text not null default '',
    shop_name text not null default '',
    username text not null default '',
    email text not null default '',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create unique index profiles_username_lower_unique
on public.profiles (lower(username));

alter table public.profiles enable row level security;

create policy profiles_select_own
on public.profiles for select to authenticated
using (id = (select auth.uid()));

create policy profiles_update_own
on public.profiles for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

grant select, update on public.profiles to authenticated;
revoke all on public.profiles from anon;

-- Auto-create profile upon signup
create or replace function public.handle_new_storewise_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_username text;
begin
    v_username := coalesce(
        nullif(trim(new.raw_user_meta_data ->> 'username'), ''),
        split_part(new.email, '@', 1)
    );

    insert into public.profiles (
        id, full_name, shop_name, username, email
    )
    values (
        new.id,
        coalesce(new.raw_user_meta_data ->> 'full_name', ''),
        coalesce(new.raw_user_meta_data ->> 'shop_name', ''),
        v_username,
        coalesce(new.email, '')
    )
    on conflict (id) do update set
        full_name = excluded.full_name,
        shop_name = excluded.shop_name,
        username = excluded.username,
        email = excluded.email;

    return new;
end;
$$;

drop trigger if exists on_storewise_auth_user_created on auth.users;
create trigger on_storewise_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_storewise_user();

-- 2. Products Table (Primary key is UUID)
create table public.products (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    name text not null,
    category text not null check (
        category in (
            'Groceries',
            'Beverages',
            'Snacks',
            'Household items'
        )
    ),
    brand text,
    quantity numeric(14,3) not null default 0 check (quantity >= 0),
    unit text not null default 'piece',
    low_stock_threshold numeric(14,3) not null default 0 check (low_stock_threshold >= 0),
    purchase_price numeric(14,2) not null default 0 check (purchase_price >= 0),
    selling_price numeric(14,2) not null default 0 check (selling_price >= 0),
    sku text,
    barcode text,
    expiry_date date,
    archived_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index products_user_name_idx
on public.products(user_id, name);

create index products_user_category_idx
on public.products(user_id, category);

create index products_user_expiry_idx
on public.products(user_id, expiry_date)
where archived_at is null;

create unique index products_user_sku_unique
on public.products(user_id, lower(sku))
where sku is not null and sku <> '';

create unique index products_user_barcode_unique
on public.products(user_id, barcode)
where barcode is not null and barcode <> '';

alter table public.products enable row level security;

create policy products_select_own
on public.products for select to authenticated
using (user_id = (select auth.uid()));

create policy products_insert_own
on public.products for insert to authenticated
with check (user_id = (select auth.uid()));

create policy products_update_own
on public.products for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy products_delete_own
on public.products for delete to authenticated
using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.products to authenticated;
revoke all on public.products from anon;

-- 3. Stock Movements (References public.products.id UUID)
create table public.stock_movements (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    product_id uuid not null references public.products(id) on delete restrict,
    movement_type text not null check (
        movement_type in (
            'initial_stock',
            'stock_in',
            'sale',
            'return',
            'adjustment',
            'cancelled_sale'
        )
    ),
    quantity_change numeric(14,3) not null,
    old_quantity numeric(14,3) not null,
    new_quantity numeric(14,3) not null,
    reason text,
    created_at timestamptz not null default now()
);

create index stock_movements_product_date_idx
on public.stock_movements(user_id, product_id, created_at desc);

alter table public.stock_movements enable row level security;

create policy movements_select_own
on public.stock_movements for select to authenticated
using (user_id = (select auth.uid()));

create policy movements_insert_own
on public.stock_movements for insert to authenticated
with check (
    user_id = (select auth.uid())
    and exists (
        select 1
        from public.products p
        where p.id = stock_movements.product_id
          and p.user_id = (select auth.uid())
    )
);

grant select, insert on public.stock_movements to authenticated;
revoke all on public.stock_movements from anon;

-- 4. Product Batches
create table public.product_batches (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    product_id uuid not null references public.products(id) on delete restrict,
    batch_code text,
    quantity numeric(14,3) not null default 0 check (quantity >= 0),
    purchase_price numeric(14,2) not null default 0 check (purchase_price >= 0),
    expiry_date date,
    received_at timestamptz not null default now(),
    created_at timestamptz not null default now()
);

create index batches_user_product_idx
on public.product_batches(user_id, product_id);

create index batches_expiry_idx
on public.product_batches(user_id, expiry_date);

alter table public.product_batches enable row level security;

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

grant select, insert, update, delete on public.product_batches to authenticated;
revoke all on public.product_batches from anon;

-- 5. Shop Settings
create table public.shop_settings (
    user_id uuid primary key references auth.users(id) on delete cascade,
    shop_name text not null,
    contact text,
    language text not null default 'en' check (language in ('en', 'kn')),
    theme text not null default 'light' check (theme in ('light', 'dark')),
    tax_rate numeric(7,3) not null default 0 check (tax_rate >= 0),
    prices_include_tax boolean not null default false,
    default_currency text not null default 'INR',
    updated_at timestamptz not null default now()
);

alter table public.shop_settings enable row level security;

create policy "Own shop settings"
on public.shop_settings for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

grant select, insert, update on public.shop_settings to authenticated;
revoke all on public.shop_settings from anon;

-- 6. Purchase Orders + Items
create table public.purchase_orders (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    order_number text not null,
    supplier_name text,
    status text not null default 'draft' check (
        status in ('draft', 'ordered', 'partially_received', 'received', 'cancelled')
    ),
    order_date date not null default current_date,
    expected_date date,
    notes text,
    created_at timestamptz not null default now(),
    unique (user_id, order_number)
);

create index orders_user_date_idx
on public.purchase_orders(user_id, order_date desc);

create table public.purchase_order_items (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    purchase_order_id uuid not null references public.purchase_orders(id) on delete restrict,
    product_id uuid not null references public.products(id) on delete restrict,
    quantity_ordered numeric(14,3) not null check (quantity_ordered > 0),
    quantity_received numeric(14,3) not null default 0 check (quantity_received >= 0),
    unit_cost numeric(14,2) not null check (unit_cost >= 0),
    expiry_date date,
    check (quantity_received <= quantity_ordered)
);

alter table public.purchase_orders enable row level security;
alter table public.purchase_order_items enable row level security;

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

grant select, insert on public.purchase_orders to authenticated;
revoke all on public.purchase_orders from anon;

grant select, insert on public.purchase_order_items to authenticated;
revoke all on public.purchase_order_items from anon;

-- 7. Sales + Sale Items
create table public.sales (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    bill_number text not null,
    sale_date timestamptz not null default now(),
    subtotal numeric(14,2) not null default 0,
    discount_amount numeric(14,2) not null default 0,
    tax_amount numeric(14,2) not null default 0,
    total_amount numeric(14,2) not null default 0,
    payment_method text not null check (payment_method in ('cash', 'UPI', 'card')),
    status text not null default 'completed' check (status in ('completed', 'cancelled', 'partially_returned', 'returned')),
    created_at timestamptz not null default now(),
    unique (user_id, bill_number)
);

create index sales_user_date_idx
on public.sales(user_id, sale_date desc);

create table public.sale_items (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    sale_id uuid not null references public.sales(id) on delete restrict,
    product_id uuid not null references public.products(id) on delete restrict,
    batch_id uuid references public.product_batches(id) on delete restrict,
    product_name text not null,
    quantity numeric(14,3) not null check (quantity > 0),
    unit text not null,
    selling_price numeric(14,2) not null check (selling_price >= 0),
    unit_cost numeric(14,2) not null check (unit_cost >= 0),
    discount_amount numeric(14,2) not null default 0,
    tax_amount numeric(14,2) not null default 0,
    line_total numeric(14,2) not null check (line_total >= 0)
);

create index sale_items_sale_idx
on public.sale_items(sale_id);

alter table public.sales enable row level security;
alter table public.sale_items enable row level security;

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

grant select, insert on public.sales to authenticated;
revoke all on public.sales from anon;

grant select, insert on public.sale_items to authenticated;
revoke all on public.sale_items from anon;

-- 8. Sale Returns + Return Items
create table public.sale_returns (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    sale_id uuid not null references public.sales(id) on delete restrict,
    return_date timestamptz not null default now(),
    reason text not null,
    refund_amount numeric(14,2) not null default 0 check (refund_amount >= 0),
    created_at timestamptz not null default now()
);

create table public.sale_return_items (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    return_id uuid not null references public.sale_returns(id) on delete restrict,
    sale_item_id uuid not null references public.sale_items(id) on delete restrict,
    quantity numeric(14,3) not null check (quantity > 0),
    restockable boolean not null default false
);

alter table public.sale_returns enable row level security;
alter table public.sale_return_items enable row level security;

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

grant select, insert on public.sale_returns to authenticated;
revoke all on public.sale_returns from anon;

grant select, insert on public.sale_return_items to authenticated;
revoke all on public.sale_return_items from anon;

-- 9. Notifications
create table public.notifications (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    notification_type text not null,
    title text not null,
    message text not null,
    is_read boolean not null default false,
    related_product_id uuid references public.products(id) on delete set null,
    created_at timestamptz not null default now()
);

create index notifications_user_date_idx
on public.notifications(user_id, created_at desc);

alter table public.notifications enable row level security;

create policy "Own notifications"
on public.notifications for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

grant select, insert, update on public.notifications to authenticated;
revoke all on public.notifications from anon;

-- 10. Functions: adjust_stock & storewise_checkout
create or replace function public.adjust_stock(
    p_product_id uuid,
    p_new_quantity numeric,
    p_reason text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_old_quantity numeric(14,3);
begin
    if v_user_id is null then
        raise exception 'Please log in first.';
    end if;

    if p_new_quantity is null or p_new_quantity < 0 then
        raise exception 'Stock quantity cannot be negative.';
    end if;

    if p_reason is null or trim(p_reason) = '' then
        raise exception 'Please provide a reason for the adjustment.';
    end if;

    select p.quantity
      into v_old_quantity
      from public.products p
     where p.id = p_product_id
       and p.user_id = v_user_id
       and p.archived_at is null
     for update;

    if not found then
        raise exception 'Product not found or archived.';
    end if;

    update public.products
       set quantity = p_new_quantity,
           updated_at = now()
     where id = p_product_id
       and user_id = v_user_id;

    insert into public.stock_movements (
        user_id,
        product_id,
        movement_type,
        quantity_change,
        old_quantity,
        new_quantity,
        reason
    )
    values (
        v_user_id,
        p_product_id,
        'adjustment',
        p_new_quantity - v_old_quantity,
        v_old_quantity,
        p_new_quantity,
        trim(p_reason)
    );

    return pg_catalog.jsonb_build_object(
        'success', true,
        'old_quantity', v_old_quantity,
        'new_quantity', p_new_quantity
    );
end;
$$;

revoke all on function public.adjust_stock(uuid, numeric, text) from public, anon;
grant execute on function public.adjust_stock(uuid, numeric, text) to authenticated;

create or replace function public.storewise_checkout(
  p_items jsonb,
  p_payment_method text default 'cash',
  p_discount_amount numeric default 0,
  p_tax_rate numeric default 0
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_item jsonb;
  v_product_id uuid;
  v_qty numeric(14,3);
  v_old_qty numeric(14,3);
  v_new_qty numeric(14,3);
  v_price numeric(14,2);
  v_cost numeric(14,2);
  v_name text;
  v_unit text;
  v_expiry date;
  v_subtotal numeric(14,2) := 0;
  v_discount numeric(14,2) := 0;
  v_tax numeric(14,2) := 0;
  v_total numeric(14,2) := 0;
  v_line numeric(14,2);
  v_line_discount numeric(14,2);
  v_line_tax numeric(14,2);
  v_sale_id uuid;
  v_bill_number text;
  v_bill_count bigint;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if v_user_id is null then
    raise exception 'Please log in before checkout.';
  end if;

  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one product to the sale.';
  end if;

  if p_payment_method not in ('cash', 'UPI', 'card') then
    raise exception 'Payment method must be cash, UPI or card.';
  end if;

  if p_discount_amount is null or p_discount_amount < 0 then
    raise exception 'Discount cannot be negative.';
  end if;

  if p_tax_rate is null or p_tax_rate < 0 or p_tax_rate > 100 then
    raise exception 'Tax rate must be between 0 and 100.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(v_user_id::text)
  );

  for v_item in select value from pg_catalog.jsonb_array_elements(p_items)
  loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::numeric;

    if v_product_id is null or v_qty is null or v_qty <= 0 then
      raise exception 'Each item needs a valid product ID and positive quantity.';
    end if;

    perform 1
      from public.products p
     where p.id = v_product_id
       and p.user_id = v_user_id
       and p.archived_at is null
     for update;

    if not found then
      raise exception 'A product was not found or is archived.';
    end if;
  end loop;

  for v_item in select value from pg_catalog.jsonb_array_elements(p_items)
  loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::numeric;

    select p.name, p.unit, p.quantity, p.selling_price,
           p.purchase_price, p.expiry_date
      into v_name, v_unit, v_old_qty, v_price, v_cost, v_expiry
      from public.products p
     where p.id = v_product_id
       and p.user_id = v_user_id
       and p.archived_at is null;

    if v_old_qty < v_qty then
      raise exception 'Insufficient stock for product: %', v_name;
    end if;

    if v_expiry is not null and v_expiry < v_today then
      raise exception 'Expired product cannot be sold: %', v_name;
    end if;

    if v_price is null or v_price < 0 then
      raise exception 'Invalid selling price for product: %', v_name;
    end if;

    v_subtotal := v_subtotal + round(v_price * v_qty, 2);
  end loop;

  if p_discount_amount > v_subtotal then
    raise exception 'Discount cannot exceed the subtotal.';
  end if;

  v_discount := round(p_discount_amount, 2);
  v_tax := round(((v_subtotal - v_discount) * p_tax_rate) / 100, 2);
  v_total := v_subtotal - v_discount + v_tax;

  select count(*) + 1
    into v_bill_count
    from public.sales s
   where s.user_id = v_user_id
     and s.created_at >= (v_today::timestamp at time zone 'Asia/Kolkata')
     and s.created_at < ((v_today + 1)::timestamp at time zone 'Asia/Kolkata');

  v_bill_number := 'SW-' || to_char(v_today, 'YYYYMMDD')
                   || '-' || lpad(v_bill_count::text, 4, '0');

  insert into public.sales (
    user_id, bill_number, subtotal, discount_amount,
    tax_amount, total_amount, payment_method, status
  )
  values (
    v_user_id, v_bill_number, v_subtotal, v_discount,
    v_tax, v_total, p_payment_method, 'completed'
  )
  returning id into v_sale_id;

  for v_item in select value from pg_catalog.jsonb_array_elements(p_items)
  loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::numeric;

    select p.name, p.unit, p.quantity, p.selling_price,
           p.purchase_price
      into v_name, v_unit, v_old_qty, v_price, v_cost
      from public.products p
     where p.id = v_product_id
       and p.user_id = v_user_id
       and p.archived_at is null
     for update;

    v_line := round(v_price * v_qty, 2);
    v_line_discount := case
      when v_subtotal > 0 then round(v_discount * v_line / v_subtotal, 2)
      else 0
    end;
    v_line_tax := case
      when v_subtotal > 0 then
        round(v_tax * (v_line - v_line_discount) /
              (v_subtotal - v_discount), 2)
      else 0
    end;

    insert into public.sale_items (
      user_id, sale_id, product_id, product_name, quantity,
      unit, selling_price, unit_cost, discount_amount,
      tax_amount, line_total
    )
    values (
      v_user_id, v_sale_id, v_product_id, v_name, v_qty,
      v_unit, v_price, coalesce(v_cost, 0), v_line_discount,
      v_line_tax, v_line - v_line_discount + v_line_tax
    );

    v_new_qty := v_old_qty - v_qty;

    update public.products
       set quantity = v_new_qty
     where id = v_product_id
       and user_id = v_user_id
       and quantity >= v_qty;

    if not found then
      raise exception 'Stock changed during checkout for: %', v_name;
    end if;

    insert into public.stock_movements (
      user_id, product_id, movement_type,
      quantity_change, old_quantity, new_quantity, reason
    )
    values (
      v_user_id, v_product_id, 'sale',
      -v_qty, v_old_qty, v_new_qty,
      'Sale ' || v_bill_number
    );
  end loop;

  return pg_catalog.jsonb_build_object(
    'success', true,
    'sale_id', v_sale_id,
    'bill_number', v_bill_number,
    'subtotal', v_subtotal,
    'discount', v_discount,
    'tax', v_tax,
    'total', v_total
  );
end;
$$;

revoke all on function public.storewise_checkout(
  jsonb, text, numeric, numeric
) from public, anon;

grant execute on function public.storewise_checkout(
  jsonb, text, numeric, numeric
) to authenticated;

-- 11. Updated_at auto-update trigger
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    new.updated_at := now();
    return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
before update on public.products
for each row execute function public.set_updated_at();

drop trigger if exists trg_shop_settings_updated_at on public.shop_settings;
create trigger trg_shop_settings_updated_at
before update on public.shop_settings
for each row execute function public.set_updated_at();

notify pgrst, 'reload schema';
