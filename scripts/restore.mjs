// Şifreli yedeği çözüp hedef veritabanına geri yükler.
// Kullanım: RESTORE_DATABASE_URL=... BACKUP_KEY=... node scripts/restore.mjs <yedek-dosyası>
// Güvenlik: hedef, canlı veritabanıyla (DATABASE_URL) aynıysa --canliya-yukle-onayliyorum olmadan çalışmaz.
import { spawn } from 'node:child_process';
import { createDecipheriv } from 'node:crypto';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';

const file = process.argv[2], keyB64 = process.env.BACKUP_KEY;
const verifyOnly = process.argv.includes('--dogrula');   // yalnızca çözülebildiğini ve içeriğin okunabildiğini kontrol eder
const target = verifyOnly ? 'dogrula' : process.env.RESTORE_DATABASE_URL;
if (!file || !target || !keyB64) { console.error('Kullanım: RESTORE_DATABASE_URL=... BACKUP_KEY=... node scripts/restore.mjs <dosya>'); process.exit(1); }
if (target === process.env.DATABASE_URL && !process.argv.includes('--canliya-yukle-onayliyorum')) {
  console.error('Hedef canlı veritabanı. Bilerek yapıyorsanız --canliya-yukle-onayliyorum ekleyin.'); process.exit(1);
}
const buf = readFileSync(file);
if (buf.subarray(0, 5).toString() !== 'MSYB1') { console.error('Bu dosya bir MSY yedeği değil.'); process.exit(1); }
const iv = buf.subarray(5, 17), tag = buf.subarray(buf.length - 16), body = buf.subarray(17, buf.length - 16);
const d = createDecipheriv('aes-256-gcm', Buffer.from(keyB64, 'base64'), iv);
d.setAuthTag(tag);
let plain;
try { plain = Buffer.concat([d.update(body), d.final()]); }
catch { console.error('Yedek çözülemedi: anahtar yanlış ya da dosya bozulmuş/değiştirilmiş.'); process.exit(1); }
if (verifyOnly) {
  // Çözülmüş yedek geçici dosyaya yazılıp okunur: pg_restore --list içindekiler listesini okuyunca durur,
  // büyük yedeği boru (stdin) ile vermek "EPIPE" hatasına yol açıyordu. Dosya hemen silinir.
  const tmp = join(mkdtempSync(join(tmpdir(), 'msy-dogrula-')), 'y.dump');
  writeFileSync(tmp, plain, { mode: 0o600 });
  const l = spawn('pg_restore', ['--list', tmp], { stdio: ['ignore', 'pipe', 'inherit'] });
  let out = ''; l.stdout.on('data', d => out += d);
  const c = await new Promise(res => l.on('close', res));
  rmSync(dirname(tmp), { recursive: true, force: true });
  const tables = (out.match(/TABLE DATA msy /g) || []).length;
  if (c !== 0 || tables < 5) { console.error('Yedek doğrulanamadı.'); process.exit(1); }
  console.log(`✓ Yedek doğrulandı: şifre çözüldü, bütünlük etiketi geçerli, ${tables} tablonun verisi okunabiliyor.`);
  process.exit(0);
}
const r = spawn('pg_restore', ['--no-owner', '--no-privileges', '--exit-on-error', '--dbname', target], { stdio: ['pipe', 'inherit', 'inherit'] });
r.stdin.end(plain);
const code = await new Promise(res => r.on('close', res));
if (code !== 0) { console.error('Geri yükleme başarısız, kod:', code); process.exit(1); }
console.log('✓ Geri yükleme tamamlandı.');
