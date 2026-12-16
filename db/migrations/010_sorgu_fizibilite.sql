-- Serbest sorguda girilen konteyner fizibilitesi değerleri, sorgu kaydıyla birlikte saklanır (tekrar açıldığında aynen gelir).
alter table msy.gtip_checks add column if not exists feas jsonb;
