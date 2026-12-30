-- Fabrikaya gönderilen "imzala ve yükle" bağlantıları. Bağlantının gizli kısmı saklanmaz (sunucu anahtarından türetilir).
create table if not exists msy.imza_istekleri (
  id         uuid primary key default gen_random_uuid(),
  file_id    uuid not null references msy.import_files(id) on delete cascade,
  mode       text not null check (mode in ('yeni', 'eski')),   -- yeni: taslağı imzalasın · eski: yüklemeden önce imzaladığını yüklesin
  gruplar    jsonb not null,                                    -- bağlantı oluşturulduğu andaki belge içeriği
  created_by uuid references msy.users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  opened_at  timestamptz,
  open_count int not null default 0,
  hazirlik   int not null default 0,
  uploads    int not null default 0
);
create index if not exists imza_istekleri_file_idx on msy.imza_istekleri (file_id, created_at desc);
