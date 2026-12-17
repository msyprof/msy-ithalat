-- Uygulama ayarları (ör. ithalatçı firma bilgileri) ve model bazında uygunluk beyanı (DoC) taslakları.
create table if not exists msy.app_settings (
  key        text primary key,
  value      jsonb not null,
  updated_by uuid references msy.users(id),
  updated_at timestamptz not null default now()
);
create table if not exists msy.doc_drafts (
  file_id    uuid not null references msy.import_files(id) on delete cascade,
  model      text not null,
  doc_date   date,
  fields     jsonb not null default '{}'::jsonb,   -- kullanıcının düzelttiği alanlar (üretici adresi, imza yetkilisi, yer vb.)
  updated_by uuid references msy.users(id),
  updated_at timestamptz not null default now(),
  primary key (file_id, model)
);
