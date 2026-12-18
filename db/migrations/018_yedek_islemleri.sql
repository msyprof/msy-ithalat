-- Yedek denemesi, geri yükleme, belge tamamlama ve aylık kurtarma tatbikatı kayıtları; geri yükleme için e-posta doğrulama kodu.
alter table msy.login_challenges drop constraint if exists login_challenges_purpose_check;
alter table msy.login_challenges add constraint login_challenges_purpose_check check (purpose in ('login', 'password_reset', 'restore'));
create table if not exists msy.backup_runs (
  id            serial primary key,
  kind          text not null check (kind in ('deneme', 'geri_yukle', 'belge_tamamla', 'tatbikat')),
  artifact_id   bigint,
  artifact_date timestamptz,
  status        text not null default 'bekliyor' check (status in ('bekliyor', 'calisiyor', 'bitti', 'hata')),
  result        jsonb,
  message       text,
  requested_by  uuid references msy.users(id) on delete set null,
  requested_email text,
  gh_run_url    text,
  created_at    timestamptz not null default now(),
  finished_at   timestamptz
);
create index if not exists backup_runs_created_idx on msy.backup_runs (created_at desc);
