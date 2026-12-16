-- "Bu cihazda oturumum açık kalsın": işaretlenen oturumlar işlemsizlikte kapanmaz, kullanıcı çıkana kadar (en çok 90 gün) açık kalır.
alter table msy.sessions add column if not exists remember boolean not null default false;
