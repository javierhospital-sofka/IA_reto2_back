create table if not exists retail_users (
  id text primary key,
  email text not null unique,
  display_name text not null,
  role text not null,
  password text not null
);

create table if not exists catalog_products (
  id text primary key,
  sku text not null unique,
  name text not null,
  category text not null,
  unit text not null,
  active boolean not null default true
);

create table if not exists catalog_stores (
  id text primary key,
  code text not null unique,
  name text not null,
  city text not null,
  active boolean not null default true
);

create table if not exists catalog_suppliers (
  id text primary key,
  name text not null,
  lead_time_days integer not null,
  active boolean not null default true
);

create table if not exists replenishment_rules (
  id text primary key,
  product_id text not null,
  store_id text not null,
  min_stock integer not null,
  target_stock integer not null,
  supplier_id text not null
);

create table if not exists inventories (
  id text primary key,
  product_id text not null,
  store_id text not null,
  available integer not null,
  reserved integer not null default 0,
  min_stock integer not null,
  target_stock integer not null,
  version integer not null,
  updated_at timestamptz not null
);

create table if not exists inventory_product_policies (
  product_id text not null,
  store_id text not null,
  min_stock integer not null,
  target_stock integer not null,
  primary key (product_id, store_id)
);

create table if not exists inventory_movements (
  id text primary key,
  inventory_id text not null,
  product_id text not null,
  store_id text not null,
  type text not null,
  quantity integer not null,
  status text not null,
  reason text not null,
  created_at timestamptz not null,
  applied_at timestamptz
);

insert into retail_users (id, email, display_name, role, password)
values ('usr-demo-admin', 'admin.retail@sofka.local', 'Admin Retail', 'inventory_admin', 'RetailDemo2026!')
on conflict (id) do nothing;

insert into catalog_products (id, sku, name, category, unit, active)
values
  ('prd-coffee-001', 'COF-001', 'Cafe premium 500g', 'abarrotes', 'bag', true),
  ('prd-rice-001', 'RIC-001', 'Arroz blanco 1kg', 'abarrotes', 'bag', true),
  ('prd-milk-001', 'MLK-001', 'Leche entera 1L', 'lacteos', 'bottle', true)
on conflict (id) do nothing;

insert into catalog_stores (id, code, name, city, active)
values
  ('store-bog-001', 'BOG-001', 'Bogota Norte', 'Bogota', true),
  ('store-med-001', 'MED-001', 'Medellin Centro', 'Medellin', true)
on conflict (id) do nothing;

insert into catalog_suppliers (id, name, lead_time_days, active)
values
  ('sup-andes-001', 'Distribuidora Andes', 3, true),
  ('sup-pacifico-001', 'Logistica Pacifico', 5, true)
on conflict (id) do nothing;

insert into replenishment_rules (id, product_id, store_id, min_stock, target_stock, supplier_id)
values
  ('rule-coffee-bog', 'prd-coffee-001', 'store-bog-001', 12, 40, 'sup-andes-001'),
  ('rule-rice-bog', 'prd-rice-001', 'store-bog-001', 18, 60, 'sup-andes-001'),
  ('rule-milk-med', 'prd-milk-001', 'store-med-001', 20, 70, 'sup-pacifico-001')
on conflict (id) do nothing;
