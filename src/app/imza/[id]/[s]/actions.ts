'use server';
// Girişsiz fabrika sayfasının işlemleri. Her çağrıda bağlantı yeniden doğrulanır; yalnızca o dosyaya imzalı declaration eklenebilir.
import { createHash, randomUUID } from 'node:crypto';
import { sql } from '@/lib/db';
import { audit } from '@/lib/audit';
import { clientInfo } from '@/lib/request';
import { processDocument } from '@/lib/docs';
import { seal, unseal } from '@/lib/upload-token';
import { kaynak, MAX_ADET, MAX_IMZA, openIstek } from '@/lib/imza';
import { uploadUrl, getRaw, delRaw, putEncrypted, sniff } from '@/lib/storage';
import { loadFile } from '@/lib/files';
import { customsPack } from '@/lib/customs-docs';

type Tok = { tmp: string; istek: string; key: string; name: string; sha: string; exp: number };
const BAD = 'This link is no longer valid. / 链接已失效。';
export async function imzaHazirla(id: string, s: string, n: number, name: string, size: number, sha: string) {
  const i = await openIstek(String(id), String(s)); if (!i) return { error: BAD };
  const g = i.gruplar[Number(n)]; if (!g) return { error: BAD };
  if (!(size > 0 && size <= MAX_IMZA)) return { error: 'Maximum file size is 15 MB. / 文件不能超过15MB。' };
  if (!/^[0-9a-f]{64}$/.test(String(sha))) return { error: 'File error. / 文件错误。' };
  const [dup] = await sql`select 1 from documents where file_id = ${i.file_id} and sha256 = ${sha} and deleted_at is null`;
  if (dup) return { error: 'This file has already been uploaded. / 该文件已上传。' };
  const ok = await sql`update imza_istekleri set hazirlik = hazirlik + 1 where id = ${i.id} and hazirlik < 60 and uploads < ${MAX_ADET} returning id`;
  if (!ok.length) return { error: 'Upload limit reached. Please contact MSY. / 已达上传上限，请联系MSY。' };
  const tmp = `tmp/${randomUUID()}`;
  return { url: await uploadUrl(tmp), token: seal('imza', { tmp, istek: i.id, key: g.key, name: String(name).slice(0, 200), sha, exp: Date.now() + 15 * 60_000 } satisfies Tok) };
}
export async function imzaBitir(id: string, s: string, token: string) {
  const i = await openIstek(String(id), String(s)), t = unseal<Tok>('imza', token); if (!i || !t || t.istek !== i.id) return { error: BAD };
  const g = i.gruplar.find(x => x.key === t.key); if (!g) return { error: BAD };
  let buf: Buffer; try { buf = await getRaw(t.tmp); } catch { return { error: 'Upload not found, please try again. / 未找到文件，请重试。' }; }
  await delRaw(t.tmp);
  if (buf.length > MAX_IMZA || createHash('sha256').update(buf).digest('hex') !== t.sha) return { error: 'The file was damaged during upload, please try again. / 文件损坏，请重试。' };
  const k = sniff(buf, t.name); if (!k || !/^(application\/pdf|image\/)/.test(k.mime)) return { error: 'Please upload a PDF, JPG or PNG file. / 请上传PDF、JPG或PNG文件。' };
  const ok = await sql`update imza_istekleri set uploads = uploads + 1 where id = ${i.id} and uploads < ${MAX_ADET} returning id`;
  if (!ok.length) return { error: 'Upload limit reached. / 已达上传上限。' };
  const doc = randomUUID(), key = `belge/${i.file_id}/${doc}`; await putEncrypted(key, buf);
  await sql`insert into documents (id, file_id, doc_type, original_name, mime, size_bytes, sha256, storage_key, ai_status, source, source_path, item_models)
    values (${doc}, ${i.file_id}, 'UB', ${t.name}, ${k.mime}, ${buf.length}, ${t.sha}, ${key}, 'bekliyor', 'imza_linki', ${kaynak(i.id, g.key)}, ${g.models})`;
  const { ip, ua } = await clientInfo();
  await audit('imza_linki_yuklendi', { ip, ua, detail: { dosya: i.file_no, istek: i.id, grup: g.name, ad: t.name, sha256: t.sha.slice(0, 16) } });
  return { ok: true, doc };
}
/** Yüklenen belgeyi okur; fabrikaya yalnızca kendi belgesiyle ilgili eksikleri söyler. */
export async function imzaOku(id: string, s: string, doc: string) {
  const i = await openIstek(String(id), String(s)); if (!i || !/^[0-9a-f-]{36}$/.test(String(doc))) return { notes: [] };
  const [d] = await sql`select id from documents where id = ${doc} and source = 'imza_linki' and starts_with(source_path, ${`imza:${i.id}:`}) and ai_status = 'bekliyor' and deleted_at is null`;
  if (!d) return { notes: [] };
  const r = await processDocument(doc); if (r.error || r.skipped) return { notes: [] };
  const [x] = await sql`select ai_data from documents where id = ${doc}`; const a = x?.ai_data ?? {}, notes: string[] = [];
  const L = await loadFile(i.file_no); const P = L && await customsPack(L.f, L.items, L.docs, L.approvedCe, L.prodDirs);
  const hi = P?.drafts[0]?.window.hi ?? null;
  if (!a.issue_date) notes.push('We could not read the date of issue. / 无法识别签署日期。');
  else if (hi && String(a.issue_date) > hi) notes.push('The date is later than the invoice or shipment date. Please contact MSY; do not change the date. / 日期晚于发票或装船日期。请联系MSY，请勿更改日期。');
  if (!a.signatory) notes.push('We could not read the name of the person who signed. / 无法识别签署人姓名。');
  return { notes };
}
