// Şifreli veritabanı yedeği alır (AES-256-GCM).
// Kullanım: DATABASE_URL=... BACKUP_KEY=<base64 32 bayt> node scripts/backup.mjs [klasör]
import { spawn } from 'node:child_process';
import { createCipheriv, randomBytes, createHash } from 'node:crypto';
import { createWriteStream, mkdirSync, readFileSync, statSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { join } from 'node:path';

let url = process.env.DATABASE_URL; const keyB64 = process.env.BACKUP_KEY;
if (url && process.env.DB_PASSWORD) { const u = new URL(url.replace(/\[YOUR-[A-Z-]*PASSWORD\]/, 'x')); u.password = encodeURIComponent(process.env.DB_PASSWORD.trim()); url = u.toString(); }
if (!url || !keyB64) { console.error('DATABASE_URL ve BACKUP_KEY gerekli.'); process.exit(1); }
const key = Buffer.from(keyB64, 'base64');
if (key.length !== 32) { console.error('BACKUP_KEY 32 baytlık base64 olmalı (openssl rand -base64 32).'); process.exit(1); }

const dir = process.argv[2] || 'backups';
mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
const file = join(dir, `msy-yedek-${stamp}.dump.enc`);
const iv = randomBytes(12);
const cipher = createCipheriv('aes-256-gcm', key, iv);
const dump = spawn('pg_dump', ['--format=custom', '--compress=9', '--no-owner', '--no-privileges', '--schema=msy', '--dbname', url], { stdio: ['ignore', 'pipe', 'inherit'] });
const [, code] = await Promise.all([
  pipeline(dump.stdout, cipher, async function* (src) {
    yield Buffer.from('MSYB1'); yield iv;
    for await (const c of src) yield c;
    yield cipher.getAuthTag();          // bütünlük etiketi: dosya değiştirilirse geri yükleme reddedilir
  }, createWriteStream(file)),
  new Promise(r => dump.on('close', r)),
]);
if (code !== 0) { console.error('pg_dump başarısız oldu, kod:', code); process.exit(1); }
const sha = createHash('sha256').update(readFileSync(file)).digest('hex');
console.log(`✓ Yedek hazır: ${file} (${(statSync(file).size / 1024).toFixed(1)} KB, sha256 ${sha.slice(0, 16)}…)`);
