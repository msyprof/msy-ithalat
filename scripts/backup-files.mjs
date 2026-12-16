// Belge dosyalarının yedeği. Dosyalar depoda zaten AES-256-GCM ile şifreli durur (STORAGE_KEY);
// bu betik onları şifreli hâlleriyle indirir, yani yedeği alan yer içeriği okuyamaz.
// Kullanım: DATABASE_URL=... [DB_PASSWORD=...] SUPABASE_URL=... SUPABASE_SECRET_KEY=... node scripts/backup-files.mjs <klasör> [--zaten-var liste.txt]
//   --son-gun N: yalnızca son N günde yüklenen belgeleri indirir (gece yedekleri; tam yedek haftada bir alınır).
import postgres from 'postgres';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';

let url = process.env.DATABASE_URL?.trim();
if (url && process.env.DB_PASSWORD) { const u = new URL(url.replace(/\[YOUR-[A-Z-]*PASSWORD\]/, 'x')); u.password = encodeURIComponent(process.env.DB_PASSWORD.trim()); url = u.toString(); }
const base = process.env.SUPABASE_URL?.trim().replace(/\/$/, '');
const key = process.env.SUPABASE_SECRET_KEY?.trim();
const bucket = process.env.STORAGE_BUCKET || 'belgeler';
if (!url || !base || !key) { console.error('DATABASE_URL, SUPABASE_URL ve SUPABASE_SECRET_KEY gerekli.'); process.exit(1); }
if (key.startsWith('sb_publishable_')) { console.error('SUPABASE_SECRET_KEY yerine yayınlanabilir (publishable) anahtar girilmiş. Supabase > Project Settings > API Keys > "Gizli anahtarlar" bölümündeki sb_secret_ ile başlayan anahtar gerekli.'); process.exit(1); }
const headers = key.startsWith('sb_') ? { apikey: key } : { apikey: key, Authorization: `Bearer ${key}` };

const out = process.argv[2] || 'belge-yedegi';
const dIdx = process.argv.indexOf('--son-gun');
const sonGun = dIdx > 0 ? Number(process.argv[dIdx + 1]) : 0;
if (dIdx > 0 && !(sonGun > 0)) { console.error('--son-gun için pozitif bir sayı verin.'); process.exit(1); }

const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
// Çöp kutusundakiler de yedeklenir: çöpten geri alınabildikleri için kaybolmamalılar.
const docs = await sql`select storage_key, size_bytes, uploaded_at > now() - make_interval(days => ${sonGun || 100000}) as recent from msy.documents where storage_key is not null order by uploaded_at`;
await sql.end();

mkdirSync(out, { recursive: true });
const manifest = []; let yeni = 0, atlanan = 0, hata = 0, toplam = 0;
for (const d of docs) {
  const k = d.storage_key;
  if (!/^[a-z0-9/_-]+$/i.test(k) || k.includes('..')) { console.error('Geçersiz anahtar atlandı:', k); hata++; continue; }
  if (!d.recent) { atlanan++; manifest.push({ key: k, skipped: true }); continue; }
  const r = await fetch(`${base}/storage/v1/object/authenticated/${bucket}/${k}`, { headers });
  if (!r.ok) { const why = (await r.text().catch(() => '')).slice(0, 160); console.error(`İndirilemedi (${r.status}): ${k} ${why}`); hata++; if (hata >= 3 && yeni === 0) { console.error('İlk dosyalar indirilemedi; ayarlar kontrol edilmeli, durduruluyor.'); break; } continue; }
  const buf = Buffer.from(await r.arrayBuffer());
  // Doğrulama: şifreli biçim başlığı ve beklenen boyut (MSYD1 + 12 bayt IV + içerik + 16 bayt etiket)
  if (buf.subarray(0, 5).toString() !== 'MSYD1' || buf.length !== Number(d.size_bytes) + 33) { console.error('Dosya beklenen biçimde değil:', k); hata++; continue; }
  const p = join(out, k); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, buf);
  manifest.push({ key: k, bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex') });
  yeni++; toplam += buf.length;
}
writeFileSync(join(out, 'liste.json'), JSON.stringify({ alindi: new Date().toISOString(), adet: docs.length, dosyalar: manifest }, null, 1));
console.log(`✓ Belge yedeği: ${yeni} yeni dosya (${(toplam / 1048576).toFixed(1)} MB), ${atlanan} zaten yedekte, ${hata} hata. Toplam kayıtlı belge: ${docs.length}.`);
if (hata) process.exit(1);
