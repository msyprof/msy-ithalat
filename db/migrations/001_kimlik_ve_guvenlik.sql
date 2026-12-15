-- MSY İthalat · 001 · Kullanıcılar, oturumlar, doğrulama kodları, işlem kaydı
-- Tüm tablolar "msy" şemasında durur. Bu şema Supabase'in otomatik web API'sine açılmaz.

create extension if not exists pgcrypto;

do $$ begin
  create type msy.kullanici_rolu as enum ('yonetici','ithalat','muhasebe','izleyici');
exception when duplicate_object then null; end $$;

create table if not exists msy.users (
  id                  uuid primary key default gen_random_uuid(),
  email               text not null,
  full_name           text not null,
  password_hash       text not null,
  role                msy.kullanici_rolu not null default 'izleyici',
  is_active           boolean not null default true,
  failed_attempts     int not null default 0,
  locked_until        timestamptz,
  password_changed_at timestamptz not null default now(),
  last_login_at       timestamptz,
  created_at          timestamptz not null default now(),
  constraint email_bicimi check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);
create unique index if not exists users_email_uq on msy.users (lower(email));

create table if not exists msy.sessions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references msy.users(id) on delete cascade,
  token_hash   bytea not null unique,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at   timestamptz not null,
  revoked_at   timestamptz,
  ip           text,
  user_agent   text
);
create index if not exists sessions_user_idx on msy.sessions (user_id) where revoked_at is null;

create table if not exists msy.login_challenges (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references msy.users(id) on delete cascade,
  purpose     text not null check (purpose in ('login','password_reset')),
  token_hash  bytea not null unique,
  code_hash   bytea,
  attempts    int not null default 0,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  consumed_at timestamptz,
  ip          text,
  user_agent  text
);
create index if not exists challenges_user_idx on msy.login_challenges (user_id, created_at desc);

create table if not exists msy.audit_log (
  id         bigserial primary key,
  at         timestamptz not null default now(),
  user_id    uuid references msy.users(id) on delete set null,
  user_email text,
  action     text not null,
  detail     jsonb not null default '{}'::jsonb,
  ip         text,
  user_agent text
);
create index if not exists audit_at_idx on msy.audit_log (at desc);
create index if not exists audit_ip_action_idx on msy.audit_log (ip, action, at desc);

-- İşlem kaydı değiştirilemez ve silinemez (veritabanı sahibi dahil, tetikleyici kapatılmadıkça).
create or replace function msy.audit_log_degismez() returns trigger language plpgsql as $$
begin
  raise exception 'İşlem kaydı değiştirilemez veya silinemez';
end $$;
drop trigger if exists audit_log_degismez on msy.audit_log;
create trigger audit_log_degismez before update or delete on msy.audit_log
  for each row execute function msy.audit_log_degismez();
drop trigger if exists audit_log_bosaltilamaz on msy.audit_log;
create trigger audit_log_bosaltilamaz before truncate on msy.audit_log
  for each statement execute function msy.audit_log_degismez();
