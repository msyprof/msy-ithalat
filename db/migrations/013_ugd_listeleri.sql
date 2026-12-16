-- Ürün güvenliği ve denetimi (ÜGD) tebliğlerinin GTİP listeleri. Listede olan GTİP için TAREKS başvurusu zorunludur.
create table if not exists msy.ugd_tebligler (
  id         text primary key,          -- ör. '2026/32'
  name       text not null,
  birim      text,                      -- denetim birimi (ör. Türk Standardları Enstitüsü)
  source_url text,
  yayim      date,
  notes      text,
  review     text[] not null default '{}',   -- OCR ile okunup resmî cetvelle eşleştirilemeyen kayıtlar (yakın GTİP'te uyarı için)
  loaded_at  timestamptz not null default now()
);
create table if not exists msy.ugd_kodlar (
  teblig_id text not null references msy.ugd_tebligler(id) on delete cascade,
  code      text not null,              -- yalnız rakam; 12 haneden kısaysa altındaki tüm kodları kapsar
  ex        boolean not null default false,
  ek        text,
  primary key (teblig_id, code, ek)
);
create index if not exists ugd_kodlar_code_idx on msy.ugd_kodlar (code);
