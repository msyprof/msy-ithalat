-- Uygulanan vergi oranları (İthalat Rejimi gümrük vergisi + İlave Gümrük Vergisi), sürümlü. "Diğer Ülkeler" (Çin) sütunu.
create table if not exists msy.duty_sets (
  id          serial primary key,
  kind        text not null check (kind in ('rejim', 'igv')),
  name        text not null,
  source      text,
  file_sha256 text,
  row_count   int not null default 0,
  is_active   boolean not null default false,
  loaded_at   timestamptz not null default now(),
  loaded_by   uuid references msy.users(id)
);
create table if not exists msy.duty_rates (
  set_id    int not null references msy.duty_sets(id) on delete cascade,
  code      text not null,
  rate_text text not null,
  rate_pct  numeric,
  list_name text,
  primary key (set_id, code)
);
-- Yükümlülük araştırmaları (yapay zekâ, resmî kaynaklı) GTİP bazında saklanır; aynı GTİP için 30 gün içinde tekrar kullanılır.
create table if not exists msy.gtip_obligations (
  id          uuid primary key default gen_random_uuid(),
  code        text not null,
  items       jsonb not null default '[]',
  sources     jsonb not null default '[]',
  summary     text,
  ai_model    text,
  created_at  timestamptz not null default now(),
  created_by  uuid references msy.users(id)
);
create index if not exists gtip_obligations_code_idx on msy.gtip_obligations (code, created_at desc);
