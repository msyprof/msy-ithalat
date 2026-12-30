-- Uygulamanın bağlandığı kısıtlı rol (msy_app) için yetkiler.
-- Her göçten (migration) sonra yeniden çalıştırılır.
grant usage on schema msy to msy_app;
grant select, insert, update, delete on msy.users, msy.sessions, msy.login_challenges to msy_app;
grant select, insert on msy.audit_log to msy_app;           -- işlem kaydı: yalnızca okuma ve ekleme
grant usage on all sequences in schema msy to msy_app;
grant usage on type msy.kullanici_rolu to msy_app;
revoke all on schema msy from public;
-- Supabase'in web API rolleri (varsa) bu şemaya hiç erişemez:
do $$ begin
  if exists (select from pg_roles where rolname = 'anon') then
    execute 'revoke all on schema msy from anon, authenticated';
    execute 'revoke all on all tables in schema msy from anon, authenticated';
  end if;
end $$;
grant select, insert, update, delete on msy.suppliers, msy.products, msy.import_files, msy.import_items, msy.check_decisions, msy.payments, msy.import_costs, msy.import_batches to msy_app;
grant select, insert, update on msy.documents to msy_app;   -- belgeler silinmez, "çöp kutusuna" işaretlenir
grant select, insert, update, delete on msy.tariff_versions, msy.tariff_lines, msy.tariff_alerts to msy_app;
grant select, insert, update on msy.gtip_checks to msy_app;    -- GTİP kontrol kayıtları silinmez
grant select, insert, update, delete on msy.duty_sets, msy.duty_rates to msy_app;
grant select, insert on msy.gtip_obligations to msy_app;
grant select, insert, update, delete on msy.ai_jobs to msy_app;
grant select, insert, update, delete on msy.ugd_tebligler, msy.ugd_kodlar to msy_app;
grant select, insert, update, delete on msy.trade_measures, msy.trade_measure_codes to msy_app;
grant select, insert, update, delete on msy.app_settings, msy.doc_drafts to msy_app;
grant select, insert, update on msy.backup_runs to msy_app; grant usage, select on sequence msy.backup_runs_id_seq to msy_app;
grant select, insert, update, delete on msy.radar_fx, msy.radar_sources, msy.radar_reports, msy.freight_quotes to msy_app;
grant select, insert, update on msy.radar_events to msy_app;
grant select, insert on msy.ai_usage to msy_app;
grant usage, select on sequence msy.radar_events_id_seq, msy.freight_quotes_id_seq, msy.ai_usage_id_seq to msy_app;
grant select, insert, update, delete on msy.oto_yukleme, msy.mevzuat to msy_app;
grant usage, select on sequence msy.oto_yukleme_id_seq, msy.mevzuat_id_seq to msy_app;
grant select, insert, update on msy.imza_istekleri to msy_app;
