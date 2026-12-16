import 'server-only';
// Belge deposu. İki sürücü: geliştirme için yerel klasör, canlıda Cloudflare R2 (S3 uyumlu, gizli kova).
// Belgeler depoya yazılmadan önce uygulama tarafından AES-256-GCM ile ayrıca şifrelenir.
import { AwsClient } from 'aws4fetch';
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { env } from './env';

const r2 = () => {
  const { R2_ACCOUNT_ID: a, R2_ACCESS_KEY_ID: k, R2_SECRET_ACCESS_KEY: sk, R2_BUCKET: b } = process.env;
  if (!a || !k || !sk || !b) return null;
  return { client: new AwsClient({ accessKeyId: k, secretAccessKey: sk, service: 's3', region: 'auto' }), base: `https://${a}.r2.cloudflarestorage.com/${b}` };
};
// Supabase Storage (gizli kova). Anahtar yalnızca sunucuda kullanılır.
const sb = () => {
  const { SUPABASE_URL: u, SUPABASE_SECRET_KEY: k } = process.env;
  if (!u || !k) return null;
  const bucket = process.env.STORAGE_BUCKET || 'belgeler';
  return { base: u.replace(/\/$/, '') + '/storage/v1', bucket, h: k.startsWith("sb_") ? { apikey: k } as Record<string, string> : { apikey: k, Authorization: `Bearer ${k}` } };
};
const localDir = () => {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_LOCAL_STORAGE !== '1') throw new Error('Belge deposu (Cloudflare R2) ayarları eksik');
  return process.env.STORAGE_DIR || join(process.cwd(), '.storage');
};
const safeKey = (key: string) => { if (!/^[a-z0-9/_-]+$/i.test(key) || key.includes('..')) throw new Error('Geçersiz depo anahtarı'); return key; };

export const storageMode = () => (sb() ? 'supabase' : r2() ? 'r2' : 'yerel');  // canlıda yerel depo kapalıdır (ALLOW_LOCAL_STORAGE yalnızca test için)

async function putRaw(key: string, body: Buffer) {
  const S = sb();
  if (S) { const r = await fetch(`${S.base}/object/${S.bucket}/${safeKey(key)}`, { method: 'POST', headers: { ...S.h, 'content-type': 'application/octet-stream', 'x-upsert': 'true' }, body: new Uint8Array(body) }); if (!r.ok) throw new Error(`Depoya yazılamadı (${r.status})`); return; }
  const c = r2();
  if (c) { const r = await c.client.fetch(`${c.base}/${safeKey(key)}`, { method: 'PUT', body: new Uint8Array(body) }); if (!r.ok) throw new Error(`Depoya yazılamadı (${r.status})`); return; }
  const p = join(localDir(), safeKey(key)); await mkdir(dirname(p), { recursive: true }); await writeFile(p, body);
}
export async function getRaw(key: string): Promise<Buffer> {
  const S = sb();
  if (S) { const r = await fetch(`${S.base}/object/authenticated/${S.bucket}/${safeKey(key)}`, { headers: S.h }); if (!r.ok) throw new Error(`Depodan okunamadı (${r.status})`); return Buffer.from(await r.arrayBuffer()); }
  const c = r2();
  if (c) { const r = await c.client.fetch(`${c.base}/${safeKey(key)}`); if (!r.ok) throw new Error(`Depodan okunamadı (${r.status})`); return Buffer.from(await r.arrayBuffer()); }
  return readFile(join(localDir(), safeKey(key)));
}
export async function delRaw(key: string) {
  const S = sb();
  if (S) { await fetch(`${S.base}/object/${S.bucket}`, { method: 'DELETE', headers: { ...S.h, 'content-type': 'application/json' }, body: JSON.stringify({ prefixes: [safeKey(key)] }) }); return; }
  const c = r2();
  if (c) { await c.client.fetch(`${c.base}/${safeKey(key)}`, { method: 'DELETE' }); return; }
  await unlink(join(localDir(), safeKey(key))).catch(() => {});
}

function storageKey() {
  const k = process.env.STORAGE_KEY;
  if (!k) throw new Error('STORAGE_KEY tanımlı değil');
  const b = Buffer.from(k, 'base64'); if (b.length !== 32) throw new Error('STORAGE_KEY 32 baytlık base64 olmalı');
  return b;
}
export function encrypt(plain: Buffer): Buffer {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', storageKey(), iv);
  const body = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([Buffer.from('MSYD1'), iv, body, c.getAuthTag()]);
}
export function decrypt(buf: Buffer): Buffer {
  if (buf.subarray(0, 5).toString() !== 'MSYD1') throw new Error('Şifreli belge biçimi tanınmadı');
  const d = createDecipheriv('aes-256-gcm', storageKey(), buf.subarray(5, 17));
  d.setAuthTag(buf.subarray(buf.length - 16));
  return Buffer.concat([d.update(buf.subarray(17, buf.length - 16)), d.final()]);
}
export const putEncrypted = (key: string, plain: Buffer) => putRaw(key, encrypt(plain));
export const getDecrypted = async (key: string) => decrypt(await getRaw(key));

/** Tarayıcının dosyayı doğrudan geçici alana yüklemesi için 10 dakikalık adres üretir. */
export async function uploadUrl(tmpKey: string): Promise<string> {
  const S = sb();
  if (S) {
    const r = await fetch(`${S.base}/object/upload/sign/${S.bucket}/${safeKey(tmpKey)}`, { method: 'POST', headers: { ...S.h, 'content-type': 'application/json' }, body: '{}' });
    if (!r.ok) throw new Error(`Yükleme adresi alınamadı (${r.status})`);
    const j = await r.json();
    return S.base + j.url;   // tarayıcı bu tek kullanımlık adrese doğrudan yükler (2 saat geçerli)
  }
  const c = r2();
  if (c) {
    const signed = await c.client.sign(`${c.base}/${safeKey(tmpKey)}?X-Amz-Expires=600`, { method: 'PUT', aws: { signQuery: true } });
    return signed.url;
  }
  const exp = Date.now() + 600_000;
  const sig = createHmac('sha256', env.authSecret).update(`${tmpKey}:${exp}`).digest('base64url');
  return `/api/belge/gecici?k=${encodeURIComponent(tmpKey)}&e=${exp}&s=${sig}`;
}
export function verifyLocalUpload(key: string, exp: string, sig: string) {
  if (!/^\d+$/.test(exp) || Number(exp) < Date.now()) return false;
  const want = createHmac('sha256', env.authSecret).update(`${key}:${exp}`).digest();
  const got = Buffer.from(sig, 'base64url');
  return got.length === want.length && timingSafeEqual(got, want);
}
export async function putLocalTmp(key: string, body: Buffer) { await putRaw(key, body); }

/** Dosyanın gerçek türünü ilk baytlarından belirler (uzantıya güvenilmez). */
export function sniff(b: Buffer, name: string): { mime: string; ext: string } | null {
  const h = b.subarray(0, 12);
  if (h.subarray(0, 5).toString() === '%PDF-') return { mime: 'application/pdf', ext: 'pdf' };
  if (h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (h.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: 'png' };
  if (h.subarray(0, 4).toString() === 'RIFF' && h.subarray(8, 12).toString() === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  if (h[0] === 0x50 && h[1] === 0x4b && h[2] === 0x03 && h[3] === 0x04) {
    if (/\.xlsx$/i.test(name)) return { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ext: 'xlsx' };
    if (/\.docx$/i.test(name)) return { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: 'docx' };
    return null;
  }
  if (h.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))) {
    if (/\.xls$/i.test(name)) return { mime: 'application/vnd.ms-excel', ext: 'xls' };
    if (/\.doc$/i.test(name)) return { mime: 'application/msword', ext: 'doc' };
  }
  return null;
}
export const MAX_UPLOAD = 25 * 1024 * 1024;
