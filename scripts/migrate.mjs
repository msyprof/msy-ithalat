// Veritabanı göçlerini (migration) sırayla uygular ve uygulama rolünü hazırlar.
// Kullanım: DATABASE_URL=... APP_DB_PASSWORD=... node scripts/migrate.mjs
import postgres from 'postgres';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let url = process.env.DATABASE_URL?.trim();
// Şifre ayrı verilirse (DB_PASSWORD) adrese güvenli biçimde yerleştirilir; özel karakterler sorun çıkarmaz.
if (url && process.env.DB_PASSWORD) {
  const u = new URL(url.replace(/\[YOUR-[A-Z-]*PASSWORD\]/, 'x'));
  u.password = encodeURIComponent(process.env.DB_PASSWORD.trim());
  url = u.toString();
}
if (!url) { console.error('DATABASE_URL tanımlı değil.'); process.exit(1); }
const local = /@(localhost|127\.0\.0\.1)|host=\/tmp/.test(url);
const sql = postgres(url, { ssl: local ? false : 'require', max: 1, prepare: false, onnotice: () => {} });

try {
  await sql`create schema if not exists msy`;
  await sql`create table if not exists msy.schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
  const done = new Set((await sql`select name from msy.schema_migrations`).map(r => r.name));
  const files = readdirSync(join(root, 'db/migrations')).filter(f => f.endsWith('.sql')).sort();
  for (const f of files) {
    if (done.has(f)) { console.log('✓ zaten uygulanmış:', f); continue; }
    const text = readFileSync(join(root, 'db/migrations', f), 'utf8');
    await sql.begin(async tx => {
      await tx.unsafe(text);
      await tx`insert into msy.schema_migrations (name) values (${f})`;
    });
    console.log('✓ uygulandı:', f);
  }
  const pw = process.env.APP_DB_PASSWORD;
  if (pw) {
    if (pw.length < 24) throw new Error('APP_DB_PASSWORD en az 24 karakter olmalı.');
    const [{ exists }] = await sql`select exists(select from pg_roles where rolname = 'msy_app') as exists`;
    const q = "'" + pw.replace(/'/g, "''") + "'";
    // Rol varsa şifre DEĞİŞTİRİLMEZ: aynı şifre bile yeniden ayarlanınca Supabase bağlantı havuzu bir süre
    // "Authentication credentials are invalid" hatası verip siteyi düşürüyordu. Şifre gerçekten değişecekse RESET_APP_DB_PASSWORD=1 verilir.
    if (!exists) await sql.unsafe(`create role msy_app with login password ${q}`);
    else if (process.env.RESET_APP_DB_PASSWORD === '1') await sql.unsafe(`alter role msy_app with login password ${q}`);
    await sql.unsafe(`alter role msy_app set search_path = msy`);
    console.log('✓ uygulama rolü (msy_app) hazır');
  }
  const [{ has }] = await sql`select exists(select from pg_roles where rolname = 'msy_app') as has`;
  if (has) { await sql.unsafe(readFileSync(join(root, 'db/grants.sql'), 'utf8')); console.log('✓ yetkiler güncellendi'); }
} catch (e) {
  console.error('HATA:', e.message); process.exitCode = 1;
} finally { await sql.end(); }
