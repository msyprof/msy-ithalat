-- Ticaret politikası önlemleri ve ölçü aletleri ithalat denetimi listeleri (resmî kaynaklardan).
-- kind: damping (dampinge/sübvansiyona karşı kesin önlem), korunma (korunma önlemi), gozetim (gözetim tebliğleri), olcu (ölçü aletleri ithalat denetimi)
create table if not exists msy.trade_measures (
  id          serial primary key,
  kind        text not null check (kind in ('damping', 'korunma', 'gozetim', 'olcu')),
  ref         text,                -- tebliğ / dosya numarası
  name        text not null,       -- ürün tanımı
  country     text,                -- menşe ülke (damping); 'Tüm Ülkeler'
  rate        text,                -- önlem tutarı / gözetim birim kıymeti (resmî metindeki gibi)
  unit        text,                -- gözetim kıymeti birimi (kg, ton, adet, m2...)
  ends        text,                -- yürürlük bitişi (varsa)
  note        text,
  source_name text not null,
  source_url  text,
  loaded_at   timestamptz not null default now()
);
create table if not exists msy.trade_measure_codes (
  measure_id int not null references msy.trade_measures(id) on delete cascade,
  code       text not null,        -- yalnız rakam; 12 haneden kısaysa altındaki tüm kodları kapsar
  excluded   boolean not null default false,   -- "... hariç" kodlar
  primary key (measure_id, code, excluded)
);
create index if not exists trade_measure_codes_code_idx on msy.trade_measure_codes (code);
-- Yükümlülük araştırmasının ek çıktıları: uygunluk beyanı standartları ve etiket gereksinimleri
alter table msy.gtip_obligations add column if not exists extra jsonb;
