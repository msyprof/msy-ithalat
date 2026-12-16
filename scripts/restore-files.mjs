// Belge yedeğini depoya geri yükler. Dosyalar şifreli hâlleriyle yüklenir (STORAGE_KEY aynı kalmalı).
// Var olan dosyaların üzerine YAZMAZ; yalnızca depoda eksik olanları yükler.
// Kullanım: SUPABASE_URL=... SUPABASE_SECRET_KEY=... node scripts/restore-files.mjs <yedek klasörü> [--dene]
//   --dene: hiçbir şey yüklemeden neyin yükleneceğini listeler.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2]; const dry = process.argv.includes('--dene');
const base = process.env.SUPABASE_URL?.trim().replace(/\/$/, ''); const key = process.env.SUPABASE_SECRET_KEY?.trim();
const bucket = process.env.STORAGE_BUCKET || 'belgeler';
if (!dir || !existsSync(join(dir, 'liste.json')) || !base || !key) { console.error('Kullanım: SUPABASE_URL=... SUPABASE_SECRET_KEY=... node scripts/restore-files.mjs <yedek klasörü> [--dene]'); process.exit(1); }
const headers = key.startsWith('sb_') ? { apikey: key } : { apikey: key, Authorization: `Bearer ${key}` };
const { dosyalar } = JSON.parse(readFileSync(join(dir, 'liste.json'), 'utf8'));
let yuklenen = 0, mevcut = 0, hata = 0;
for (const f of dosyalar.filter(f => !f.skipped)) {
  if (!/^[a-z0-9/_-]+$/i.test(f.key) || f.key.includes('..')) { hata++; continue; }
  const head = await fetch(`${base}/storage/v1/object/info/authenticated/${bucket}/${f.key}`, { headers });
  if (head.ok) { mevcut++; continue; }
  if (dry) { console.log('yüklenecek:', f.key); yuklenen++; continue; }
  const r = await fetch(`${base}/storage/v1/object/${bucket}/${f.key}`, { method: 'POST', headers: { ...headers, 'content-type': 'application/octet-stream', 'x-upsert': 'false' }, body: readFileSync(join(dir, f.key)) });
  if (r.ok) yuklenen++; else { console.error(`Yüklenemedi (${r.status}): ${f.key}`); hata++; }
}
console.log(`${dry ? '(deneme) ' : ''}✓ ${yuklenen} dosya ${dry ? 'yüklenecek' : 'geri yüklendi'}, ${mevcut} dosya zaten depoda, ${hata} hata.`);
if (hata) process.exit(1);
