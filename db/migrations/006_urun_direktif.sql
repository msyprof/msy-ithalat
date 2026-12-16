-- Ürün bazında zorunlu direktifler: gelen uygunluk beyanında bunlardan biri eksikse uyarı verilir.
alter table msy.products add column if not exists required_directives text[] not null default '{}';
