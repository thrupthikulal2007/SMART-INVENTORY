
-- StoreWise: Core database schema
-- Run this file first in the Supabase SQL Editor.

create extension if not exists pgcrypto;

-- 1. User profiles
create table if not exists public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    full_name text not null default '',
    shop_name text not null default '',
    username text not null,
    email text not null default '',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create unique index if not exists profiles_username_lower_unique
on public.profiles (lower(username));

alter table public.profiles enable row level security;

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own
on public.profiles for select to authenticated
using (id = (select auth.uid()));

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own
on public.profiles for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

grant select, update on public.profiles to authenticated;
revoke all on public.profiles from anon;

-- 2. Automatically create a profile after registration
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
    );

    return new;
end;
$$;

drop trigger if exists on_storewise_auth_user_created on auth.users;
create trigger on_storewise_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_storewise_user();

-- 3. Products
create table if not exists public.products (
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
    quantity numeric(12,3) not null default 0
        check (quantity >= 0),
    unit text not null default 'piece',
    low_stock_threshold numeric(12,3) not null
        check (low_stock_threshold >= 0),
    purchase_price numeric(12,2) not null default 0
        check (purchase_price >= 0),
    selling_price numeric(12,2) not null default 0
        check (selling_price >= 0),
    sku text,
    barcode text,
    expiry_date date,
    archived_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists products_user_name_idx
on public.products(user_id, name);

create index if not exists products_user_category_idx
on public.products(user_id, category);

create index if not exists products_user_expiry_idx
on public.products(user_id, expiry_date)
where archived_at is null;

create unique index if not exists products_user_sku_unique
on public.products(user_id, lower(sku))
where sku is not null and sku <> '';

create unique index if not exists products_user_barcode_unique
on public.products(user_id, barcode)
where barcode is not null and barcode <> '';

alter table public.products enable row level security;

drop policy if exists products_select_own on public.products;
create policy products_select_own
on public.products for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists products_insert_own on public.products;
create policy products_insert_own
on public.products for insert to authenticated
with check (user_id = (select auth.uid()));

drop policy if exists products_update_own on public.products;
create policy products_update_own
on public.products for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

drop policy if exists products_delete_own on public.products;
create policy products_delete_own
on public.products for delete to authenticated
using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.products to authenticated;
revoke all on public.products from anon;

-- 4. Stock movement history
create table if not exists public.stock_movements (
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
    quantity_change numeric(12,3) not null,
    old_quantity numeric(12,3) not null,
    new_quantity numeric(12,3) not null,
    reason text,
    created_at timestamptz not null default now()
);

create index if not exists stock_movements_product_date_idx
on public.stock_movements(user_id, product_id, created_at desc);

alter table public.stock_movements enable row level security;

drop policy if exists movements_select_own on public.stock_movements;
create policy movements_select_own
on public.stock_movements for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists movements_insert_own on public.stock_movements;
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

-- 5. Safely adjust stock and record the movement together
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
    v_old_quantity numeric(12,3);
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
