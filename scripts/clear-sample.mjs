// Örnek (test) verileri siler: tedarikçiler, ürünler, ithalat dosyaları, kalemler, belgeler, ödemeler, maliyetler,
// kontrol kararları, aktarım kayıtları ve depodaki belge dosyaları.
// KORUNANLAR: kullanıcı hesapları, oturumlar ve işlem geçmişi (audit_log; zaten silinemez).
// GERİ ALINAMAZ. Çalışmadan önce açık onay ister: ONAY=ORNEK-VERILERI-SIL
// Kullanım: DATABASE_URL=... DB_PASSWORD=... SUPABASE_URL=... SUPABASE_SECRET_KEY=... ONAY=ORNEK-VERILERI-SIL node scripts/clear-sample.mjs
import postgres from 'postgres';

if (process.env.ONAY !== 'ORNEK-VERILERI-SIL') { console.error('Onay verilmedi (ONAY=ORNEK-VERILERI-SIL gerekli). Hiçbir şey silinmedi.'); process.exit(1); }
let url = process.env.DATABASE_URL?.trim();
if (url && process.env.DB_PASSWORD) { const u = new URL(url.replace(/\[YOUR-[A-Z-]*PASSWORD\]/, 'x')); u.password = encodeURIComponent(process.env.DB_PASSWORD.trim()); url = u.toString(); }
const base = process.env.SUPABASE_URL?.trim().replace(/\/$/, ''); const key = process.env.SUPABASE_SECRET_KEY?.trim();
const bucket = process.env.STORAGE_BUCKET || 'belgeler';
if (!url || !base || !key) { console.error('DATABASE_URL, SUPABASE_URL ve SUPABASE_SECRET_KEY gerekli.'); process.exit(1); }
const headers = key.startsWith('sb_') ? { apikey: key } : { apikey: key, Authorization: `Bearer ${key}` };
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });

// Depodaki tüm nesneleri (belge/ ve tmp/) listeler
async function listAll(prefix) {
  const out = [];
  const r = await fetch(`${base}/storage/v1/object/list/${bucket}`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ prefix, limit: 1000, offset: 0 }) });
  if (!r.ok) throw new Error(`Depo listelenemedi (${r.status}) ${await r.text()}`);
  for (const o of await r.json()) {
    const p = prefix ? `${prefix}/${o.name}` : o.name;
    if (o.id === null) out.push(...await listAll(p)); else out.push(p);   // id yoksa klasördür
  }
  return out;
}

const before = (await sql`select (select count(*) from msy.suppliers)::int s, (select count(*) from msy.products)::int p, (select count(*) from msy.import_files)::int f, (select count(*) from msy.documents)::int d, (select count(*) from msy.payments)::int o, (select count(*) from msy.users)::int u, (select count(*) from msy.audit_log)::int a`)[0];
console.log('Silmeden önce:', before);

// 1) Depodaki dosyalar
const objs = [...await listAll('belge'), ...await listAll('tmp')];
for (let i = 0; i < objs.length; i += 500) {
  const r = await fetch(`${base}/storage/v1/object/${bucket}`, { method: 'DELETE', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ prefixes: objs.slice(i, i + 500) }) });
  if (!r.ok) { console.error(`Depodan silinemedi (${r.status}) ${await r.text()}`); process.exit(1); }
}
const left = [...await listAll('belge'), ...await listAll('tmp')];
if (left.length) { console.error(`Depoda ${left.length} dosya kaldı; veritabanına dokunulmadı.`); process.exit(1); }
console.log(`✓ Depodan ${objs.length} dosya silindi.`);

// 2) Veritabanı (tek işlem: ya hepsi ya hiçbiri)
await sql.begin(async t => {
  await t`delete from msy.payments`;
  await t`delete from msy.check_decisions`;
  await t`delete from msy.import_costs`;
  await t`delete from msy.documents`;
  await t`delete from msy.import_items`;
  await t`delete from msy.import_files`;
  await t`delete from msy.import_batches`;
  await t`delete from msy.products`;
  await t`delete from msy.suppliers`;
  await t`insert into msy.audit_log (action, detail) values ('ornek_veriler_silindi', ${t.json({ tedarikci: before.s, urun: before.p, dosya: before.f, belge: before.d, depo_dosyasi: objs.length, kaynak: 'GitHub Actions' })})`;
});
const after = (await sql`select (select count(*) from msy.suppliers)::int s, (select count(*) from msy.products)::int p, (select count(*) from msy.import_files)::int f, (select count(*) from msy.documents)::int d, (select count(*) from msy.payments)::int o, (select count(*) from msy.users)::int u, (select count(*) from msy.audit_log)::int a`)[0];
await sql.end();
console.log('Sildikten sonra:', after);
if (after.s || after.p || after.f || after.d || after.o || after.u !== before.u || after.a <= before.a) { console.error('Beklenmeyen sonuç!'); process.exit(1); }
console.log(`✓ Örnek veriler silindi. Kullanıcı hesapları (${after.u}) ve işlem geçmişi (${after.a} kayıt) korundu.`);
