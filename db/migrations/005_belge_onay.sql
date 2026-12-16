-- Onaylı referans belge (ör. CE Uygunluk Beyanı): aynı tedarikçiden gelen yeni beyanlar bununla karşılaştırılır.
alter table msy.documents add column if not exists approved_at timestamptz;
alter table msy.documents add column if not exists approved_by uuid references msy.users(id);
create index if not exists documents_approved_idx on msy.documents (doc_type, approved_at desc) where approved_at is not null;
