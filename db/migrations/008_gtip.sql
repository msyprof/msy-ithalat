-- GTİP: resmî tarife cetveli (sürümlü), ürün bazında GTİP kontrol kayıtları ve tarife değişikliği uyarıları.
create table if not exists msy.tariff_versions (
  id          serial primary key,
  name        text not null,
  source      text,
  file_sha256 text,
  line_count  int not null default 0,
  leaf_count  int not null default 0,
  is_active   boolean not null default false,
  loaded_at   timestamptz not null default now(),
  loaded_by   uuid references msy.users(id)
);
create table if not exists msy.tariff_lines (
  version_id  int not null references msy.tariff_versions(id) on delete cascade,
  code        text not null,          -- yalnızca rakam (12 hane = beyan edilebilir kod)
  is_leaf     boolean not null,
  heading     text not null,          -- ilk 4 hane (ör. 8467)
  description text not null,
  full_desc   text not null,          -- üst başlıklarla birlikte tam tanım
  unit        text,
  duty        text,
  primary key (version_id, code)
);
create index if not exists tariff_lines_heading_idx on msy.tariff_lines (version_id, heading);

create table if not exists msy.gtip_checks (
  id             uuid primary key default gen_random_uuid(),
  model          text not null,
  product_id     uuid references msy.products(id) on delete set null,
  input          jsonb not null,       -- ürün adı, marka, model, teknik özellikler (yapay zekâya giden bilgi)
  user_code      text,
  result         text not null,        -- uyumlu | uyumsuz | oneri | eksik_bilgi | bulunamadi
  suggested_code text,
  alternatives   jsonb not null default '[]',
  missing        jsonb not null default '[]',
  reasoning      text,
  history        jsonb not null default '[]',
  version_id     int references msy.tariff_versions(id) on delete set null,
  ai_model       text,
  checked_at     timestamptz not null default now(),
  checked_by     uuid references msy.users(id),
  decision       text,                 -- onaylandi | kendi_kodu
  decision_code  text,
  decision_note  text,
  decided_at     timestamptz,
  decided_by     uuid references msy.users(id)
);
create index if not exists gtip_checks_model_idx on msy.gtip_checks (lower(model), checked_at desc);

alter table msy.products add column if not exists brand text;
alter table msy.products add column if not exists specs text;
alter table msy.products add column if not exists gtip_check_id uuid references msy.gtip_checks(id) on delete set null;
alter table msy.products add column if not exists gtip_approved_at timestamptz;
alter table msy.products add column if not exists gtip_version_id int references msy.tariff_versions(id) on delete set null;

create table if not exists msy.tariff_alerts (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references msy.products(id) on delete cascade,
  version_id  int not null references msy.tariff_versions(id) on delete cascade,
  code        text,
  kind        text not null,          -- kod_yok | tanim_degisti | eksik_hane
  detail      jsonb not null default '{}',
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references msy.users(id)
);
create unique index if not exists tariff_alerts_uq on msy.tariff_alerts (product_id, version_id);
