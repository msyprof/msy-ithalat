-- MSY Ekonomik Radar: kur geçmişi, kaynak durumları, uyarılar, günlük rapor, navlun teklifleri,
-- yapay zekâ harcama kaydı ve ürün satış fiyatı. Mevcut tablolardaki veriler değiştirilmez.
create table if not exists msy.radar_fx (
  day   date not null,
  code  text not null,               -- USD, EUR, CNY
  rate  numeric(14,4) not null,      -- TCMB döviz satış kuru (1 birim için TL)
  primary key (day, code)
);
create table if not exists msy.radar_sources (
  key        text primary key,       -- ör. 'resmigazete', 'damping_listesi', 'calisma_kilidi'
  value      jsonb not null default '{}'::jsonb,
  checked_at timestamptz,
  changed_at timestamptz
);
create table if not exists msy.radar_events (
  id          bigserial primary key,
  fp          text not null unique,  -- parmak izi: aynı gelişme ikinci kez kaydedilmez
  cat         text not null check (cat in ('doviz','ekonomi','cin','gumruk','navlun','lojistik')),
  kind        text not null check (kind in ('risk','firsat','bilgi')),
  level       text not null check (level in ('yuksek','orta','dusuk')),
  title       text not null,
  body        text not null default '',
  action      text,                  -- önerilen işlem
  impact      jsonb not null default '{}'::jsonb,   -- etkilenen dosyalar/ürünler ve tutarlar
  source_name text,
  source_url  text,
  source_date date,
  verified    boolean not null default false,       -- resmî kaynaktan mı
  by_ai       boolean not null default false,
  effective   date,                  -- yürürlük tarihi (mevzuatta)
  seen_at     timestamptz,
  seen_by     uuid references msy.users(id),
  created_at  timestamptz not null default now()
);
create index if not exists radar_events_created_idx on msy.radar_events (created_at desc);
create table if not exists msy.radar_reports (
  day        date primary key,
  data       jsonb not null,
  created_at timestamptz not null default now()
);
create table if not exists msy.freight_quotes (
  id          bigserial primary key,
  kind        text not null default 'teklif' check (kind in ('teklif','endeks')),
  quote_date  date not null,
  valid_until date,
  forwarder   text not null,         -- teklif veren firma ya da endeksin adı
  pol         text not null,
  pod         text not null,
  container   text not null,         -- 20DC, 40DC, 40HC
  amount_usd  numeric(12,2) not null check (amount_usd >= 0),
  transit_days int,
  source_url  text,
  note        text,
  created_by  uuid references msy.users(id),
  created_at  timestamptz not null default now()
);
create table if not exists msy.ai_usage (
  id            bigserial primary key,
  at            timestamptz not null default now(),
  feature       text not null,       -- belge, gtip, yukumluluk, foto, radar_mevzuat, radar_haber, diger
  model         text,
  input_tokens  int not null default 0,
  output_tokens int not null default 0,
  web_searches  int not null default 0,
  cost_usd      numeric(10,4) not null default 0
);
create index if not exists ai_usage_at_idx on msy.ai_usage (at);
alter table msy.products add column if not exists sale_price numeric(14,2);
insert into msy.app_settings (key, value) values
  ('ai_butce', '{"aylik_usd": 15, "tum_isleri_durdur": false}'::jsonb),
  ('ai_fiyat', '{"girdi_mtok": 2, "cikti_mtok": 10, "arama_adet": 0.01, "kaynak": "Anthropic fiyat listesi, Claude Sonnet 5.5"}'::jsonb)
on conflict (key) do nothing;
