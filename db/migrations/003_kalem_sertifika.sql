-- Kalem bazında "sertifika / etiket kontrolü gerekli mi?" bilgisi.
-- Yedek parça, aksesuar gibi kalemler için CE/test raporu ve etiket kontrolü yapılmaz.
alter table msy.import_items add column if not exists needs_cert boolean not null default true;
