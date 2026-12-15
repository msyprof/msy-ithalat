-- MSY İthalat · 002 · Tedarikçiler, ürünler, ithalat dosyaları, belgeler, ödemeler, maliyet, kontrol kararları, aktarım

create table if not exists msy.suppliers (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  short_name    text not null,
  city          text,
  country       text not null default 'Çin',
  contact_name  text,
  email         text,
  phone         text,
  bank_info     text,
  product_groups text,
  notes         text,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);
create unique index if not exists suppliers_short_uq on msy.suppliers (lower(short_name));

create table if not exists msy.products (
  id                uuid primary key default gen_random_uuid(),
  supplier_id       uuid references msy.suppliers(id) on delete set null,
  model             text not null,
  description       text not null,
  gtip              text,
  unit_weight_kg    numeric(10,3),
  units_per_carton  int,
  notes             text,
  created_at        timestamptz not null default now()
);
create unique index if not exists products_model_uq on msy.products (lower(model));

create table if not exists msy.import_files (
  id             uuid primary key default gen_random_uuid(),
  file_no        text not null unique,
  supplier_id    uuid not null references msy.suppliers(id),
  title          text not null,
  status         smallint not null default 0 check (status between 0 and 6),
  currency       text not null default 'USD',
  deposit_pct    numeric(5,2) not null default 30,
  container_type text,
  container_no   text,
  seal_no        text,
  vessel         text,
  pol            text,
  pod            text,
  incoterm       text default 'FOB',
  pi_no          text,
  pi_date        date,
  etd            date,
  eta            date,
  customs_stage  smallint not null default 0 check (customs_stage between 0 and 6),
  customs_decl_no text,
  customs_line   text,
  is_historic    boolean not null default false,
  notes          text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists msy.import_items (
  id             uuid primary key default gen_random_uuid(),
  file_id        uuid not null references msy.import_files(id) on delete cascade,
  product_id     uuid references msy.products(id) on delete set null,
  model          text not null,
  description    text,
  qty            int not null check (qty > 0),
  unit_price     numeric(14,4) not null check (unit_price >= 0),
  gtip           text,
  unit_weight_kg numeric(10,3),
  sort           int not null default 0
);
create index if not exists items_file_idx on msy.import_items (file_id);

create table if not exists msy.documents (
  id             uuid primary key default gen_random_uuid(),
  file_id        uuid not null references msy.import_files(id) on delete restrict,
  doc_type       text not null,
  original_name  text not null,
  mime           text not null,
  size_bytes     bigint not null,
  sha256         text not null,
  storage_key    text not null unique,
  uploaded_by    uuid references msy.users(id),
  uploaded_at    timestamptz not null default now(),
  source         text not null default 'yukleme',     -- yukleme | aktarim
  source_path    text,
  ai_status      text not null default 'bekliyor' check (ai_status in ('bekliyor','okunuyor','okundu','hata','desteklenmiyor')),
  ai_data        jsonb,
  ai_confidence  numeric(4,3),
  ai_error       text,
  ai_model       text,
  ai_read_at     timestamptz,
  deleted_at     timestamptz,
  deleted_by     uuid references msy.users(id)
);
create index if not exists documents_file_idx on msy.documents (file_id) where deleted_at is null;
create index if not exists documents_ai_idx on msy.documents (ai_status) where deleted_at is null;

create table if not exists msy.check_decisions (
  file_id     uuid not null references msy.import_files(id) on delete cascade,
  check_key   text not null,
  decision    text not null check (decision in ('kabul','sor')),
  note        text,
  decided_by  uuid references msy.users(id),
  decided_at  timestamptz not null default now(),
  primary key (file_id, check_key)
);

create table if not exists msy.payments (
  id           uuid primary key default gen_random_uuid(),
  file_id      uuid not null references msy.import_files(id) on delete cascade,
  kind         text not null check (kind in ('kapora','bakiye','diger')),
  amount       numeric(14,2) not null check (amount >= 0),
  currency     text not null default 'USD',
  due_date     date,
  paid_at      date,
  bank_ref     text,
  document_id  uuid references msy.documents(id) on delete set null,
  notes        text,
  created_at   timestamptz not null default now()
);
create index if not exists payments_file_idx on msy.payments (file_id);

create table if not exists msy.import_costs (
  file_id       uuid primary key references msy.import_files(id) on delete cascade,
  freight_usd   numeric(14,2) not null default 0,
  insurance_usd numeric(14,2) not null default 0,
  bank_usd      numeric(14,2) not null default 0,
  fx_rate       numeric(12,4) not null default 0,
  duty_try      numeric(16,2) not null default 0,
  broker_try    numeric(16,2) not null default 0,
  transport_try numeric(16,2) not null default 0,
  other_try     numeric(16,2) not null default 0,
  alloc_method  text not null default 'deger' check (alloc_method in ('deger','agirlik','adet')),
  is_final      boolean not null default false,
  updated_at    timestamptz not null default now()
);

create table if not exists msy.import_batches (
  id          uuid primary key default gen_random_uuid(),
  created_by  uuid references msy.users(id),
  created_at  timestamptz not null default now(),
  root_name   text,
  file_count  int not null default 0,
  status      text not null default 'onizleme' check (status in ('onizleme','tamamlandi','iptal'))
);
