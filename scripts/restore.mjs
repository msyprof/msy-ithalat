// Şifreli yedeği çözüp hedef veritabanına geri yükler.
// Kullanım: RESTORE_DATABASE_URL=... BACKUP_KEY=... node scripts/restore.mjs <yedek-dosyası>
// Güvenlik: hedef, canlı veritabanıyla (DATABASE_URL) aynıysa --canliya-yukle-onayliyorum olmadan çalışmaz.
import { spawn } from 'node:child_process';
import { createDecipheriv } from 'node:crypto';
import { readFileSync } from 'node:fs';

const file = process.argv[2], target = process.env.RESTORE_DATABASE_URL, keyB64 = process.env.BACKUP_KEY;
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
const r = spawn('pg_restore', ['--no-owner', '--no-privileges', '--exit-on-error', '--dbname', target], { stdio: ['pipe', 'inherit', 'inherit'] });
r.stdin.end(plain);
const code = await new Promise(res => r.on('close', res));
if (code !== 0) { console.error('Geri yükleme başarısız, kod:', code); process.exit(1); }
console.log('✓ Geri yükleme tamamlandı.');
