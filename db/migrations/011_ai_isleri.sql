-- Uzun süren yapay zekâ işleri (GTİP kontrolü, yükümlülük araştırması, fotoğraf tanıma) arka planda çalışır.
-- Ekran işi başlatır, sonucu birkaç saniyede bir sorar. Böylece sunucu süre sınırına (10–26 sn) takılmaz.
create table if not exists msy.ai_jobs (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('gtip', 'yukumluluk', 'foto')),
  input       jsonb not null,
  status      text not null default 'bekliyor' check (status in ('bekliyor', 'calisiyor', 'bitti', 'hata')),
  result      jsonb,
  error       text,
  user_id     uuid not null references msy.users(id),
  created_at  timestamptz not null default now(),
  started_at  timestamptz,
  finished_at timestamptz
);
create index if not exists ai_jobs_created_idx on msy.ai_jobs (created_at);
