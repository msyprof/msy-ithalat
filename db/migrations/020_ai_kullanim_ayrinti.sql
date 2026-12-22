-- Yapay zekâ harcama kaydına ayrıntı: hangi iş için (ör. "Fatura belgesi", "GTİP: MSY-PS21"), hangi ithalat dosyası ve kim başlattı.
alter table msy.ai_usage add column if not exists ref text;
alter table msy.ai_usage add column if not exists file_id uuid references msy.import_files(id) on delete set null;
alter table msy.ai_usage add column if not exists user_id uuid references msy.users(id) on delete set null;
create index if not exists ai_usage_file_idx on msy.ai_usage (file_id) where file_id is not null;
