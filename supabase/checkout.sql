
-- StoreWise: checkout function
-- Run after schema.sql and advanced_schema.sql.
-- Uses products.quantity as the stock source.

create extension if not exists pgcrypto;

-- Ensure the sales table has the totals used by checkout.
alter table public.sales
  add column if not exists subtotal numeric(12,2) not null default 0,
  add column if not exists discount_total numeric(12,2) not null default 0,
  add column if not exists tax_total numeric(12,2) not null default 0,
  add column if not exists grand_total numeric(12,2) not null default 0,
  add column if not exists created_at timestamptz not null default now();

-- Ensure sale items can store a historical snapshot of prices.
alter table public.sale_items
  add column if not exists product_name text,
  add column if not exists quantity numeric(12,3),
  add column if not exists unit text,
  add column if not exists selling_price numeric(12,2),
  add column if not exists unit_cost numeric(12,2),
  add column if not exists discount_amount numeric(12,2) default 0,
  add column if not exists tax_amount numeric(12,2) default 0,
  add column if not exists line_total numeric(12,2);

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
  v_qty numeric(12,3);
  v_old_qty numeric(12,3);
  v_price numeric(12,2);
  v_cost numeric(12,2);
  v_name text;
  v_unit text;
  v_expiry date;
  v_subtotal numeric(12,2) := 0;
  v_discount numeric(12,2) := 0;
  v_tax numeric(12,2) := 0;
  v_total numeric(12,2) := 0;
  v_line numeric(12,2);
  v_line_discount numeric(12,2);
  v_line_tax numeric(12,2);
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

  -- Lock this shop's checkout numbering to avoid duplicate bill numbers.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(v_user_id::text)
  );

  -- Validate products and lock stock rows before calculating the bill.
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

  -- Calculate subtotal using current database prices.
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

  -- Generate a daily bill number for this shop.
  select count(*) + 1
    into v_bill_count
    from public.sales s
   where s.user_id = v_user_id
     and s.created_at >= (v_today::timestamp at time zone 'Asia/Kolkata')
     and s.created_at < ((v_today + 1)::timestamp at time zone 'Asia/Kolkata');

  v_bill_number := 'SW-' || to_char(v_today, 'YYYYMMDD')
                   || '-' || lpad(v_bill_count::text, 4, '0');

  insert into public.sales (
    user_id, bill_number, subtotal, discount_total,
    tax_total, grand_total, payment_method, status
  )
  values (
    v_user_id, v_bill_number, v_subtotal, v_discount,
    v_tax, v_total, p_payment_method, 'completed'
  )
  returning id into v_sale_id;

  -- Record item snapshots and deduct stock.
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

    -- Spread the bill discount proportionally across items.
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

    update public.products
       set quantity = quantity - v_qty
     where id = v_product_id
       and user_id = v_user_id
       and quantity >= v_qty;

    if not found then
      raise exception 'Stock changed during checkout for: %', v_name;
    end if;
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
