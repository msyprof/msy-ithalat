-- Belge hangi kalem(ler) için yüklendi? Boşsa eşleşme, belgede okunan modellere göre yapılır.
alter table msy.documents add column if not exists item_models text[] not null default '{}';
-- Etiket fotoğrafı: ürün etiketi mi, koli etiketi mi (boşsa yapay zekânın okuduğuna bakılır).
alter table msy.documents add column if not exists label_kind text check (label_kind in ('urun','koli'));
