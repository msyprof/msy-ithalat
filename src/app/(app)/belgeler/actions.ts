'use server';
import { revalidatePath } from 'next/cache';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { sql } from '@/lib/db';
import { env } from '@/lib/env';
import { ctx, s } from '@/lib/act';
import { uploadUrl, getRaw, delRaw, putEncrypted, sniff, MAX_UPLOAD } from '@/lib/storage';
import { aiSupportsType, aiSupportsMime } from '@/lib/ai';
import { processDocument } from '@/lib/docs';
import { docType } from '@/lib/domain';
import type { AState } from '@/components/ActionForm';

const sign = (p: string) => createHmac('sha256', env.authSecret).update('upload:' + p).digest('base64url');

export async function prepareUpload(no: string, type: string, name: string, size: number, sha256: string) {
  await ctx('belge');
  if (!docType(type)) return { error: 'Belge türü geçersiz.' };
  if (!(size > 0 && size <= MAX_UPLOAD)) return { error: 'Dosya en fazla 25 MB olabilir.' };
  if (!/^[0-9a-f]{64}$/.test(sha256)) return { error: 'Dosya parmak izi geçersiz.' };
  const [f] = await sql`select id from import_files where file_no = ${no}`;
  if (!f) return { error: 'Dosya bulunamadı.' };
  const [dup] = await sql`select doc_type from documents where file_id = ${f.id} and sha256 = ${sha256} and deleted_at is null`;
  if (dup) return { error: `Bu belge bu dosyaya zaten yüklenmiş (${docType(dup.doc_type)?.label}).` };
  const tmp = `tmp/${randomUUID()}`;
  const payload = JSON.stringify({ tmp, fileId: f.id, type, name: name.slice(0, 200), size, sha256, exp: Date.now() + 15 * 60_000 });
  return { url: await uploadUrl(tmp), token: Buffer.from(payload).toString('base64url') + '.' + sign(payload) };
}

export async function finalizeUpload(token: string, source: 'yukleme' | 'aktarim' = 'yukleme', sourcePath?: string) {
  const c = await ctx('belge');
  const [b64, sig] = String(token).split('.');
  const payload = Buffer.from(b64 || '', 'base64url').toString();
  const want = Buffer.from(sign(payload)), got = Buffer.from(sig || '');
  if (want.length !== got.length || !timingSafeEqual(want, got)) return { error: 'Yükleme doğrulanamadı.' };
  const p = JSON.parse(payload) as { tmp: string; fileId: string; type: string; name: string; size: number; sha256: string; exp: number };
  if (p.exp < Date.now()) return { error: 'Yükleme süresi doldu, tekrar deneyin.' };
  let buf: Buffer;
  try { buf = await getRaw(p.tmp); } catch { return { error: 'Yüklenen dosya bulunamadı.' }; }
  await delRaw(p.tmp);
  if (buf.length > MAX_UPLOAD) return { error: 'Dosya çok büyük.' };
  const sha = createHash('sha256').update(buf).digest('hex');
  if (sha !== p.sha256) return { error: 'Dosya yükleme sırasında bozuldu (parmak izi uyuşmadı). Tekrar deneyin.' };
  const kind = sniff(buf, p.name);
  if (!kind) return { error: 'Desteklenmeyen dosya türü. PDF, JPG, PNG, WEBP, XLSX/XLS veya DOCX yükleyin.' };
  const id = randomUUID(), key = `belge/${p.fileId}/${id}`;
  await putEncrypted(key, buf);
  const ai = aiSupportsType(p.type) && aiSupportsMime(kind.mime) ? 'bekliyor' : 'desteklenmiyor';
  await sql`insert into documents (id, file_id, doc_type, original_name, mime, size_bytes, sha256, storage_key, uploaded_by, ai_status, source, source_path)
    values (${id}, ${p.fileId}, ${p.type}, ${p.name}, ${kind.mime}, ${buf.length}, ${sha}, ${key}, ${c.me.id}, ${ai}, ${source}, ${sourcePath ?? null})`;
  const [f] = await sql`select file_no from import_files where id = ${p.fileId}`;
  await c.log('belge_yuklendi', { dosya: f.file_no, tur: p.type, ad: p.name, sha256: sha.slice(0, 16) });
  revalidatePath(`/dosyalar/${f.file_no}`);
  return { ok: true, id, ai };
}

export async function trashDoc(_: AState, fd: FormData): Promise<AState> {
  const c = await ctx('belge');
  const id = s(fd, 'id', 40), back = s(fd, 'back', 40);
  const r = await sql`update documents set deleted_at = now(), deleted_by = ${c.me.id} where id = ${id} and deleted_at is null returning doc_type, original_name`;
  if (r.length) await c.log('belge_silindi', { belge: id, ad: r[0].original_name });
  revalidatePath(back.startsWith('/') ? back : '/belgeler');
  return { ok: 'Belge çöp kutusuna taşındı; dilediğiniz zaman geri alabilirsiniz.' };
}
export async function restoreDoc(_: AState, fd: FormData): Promise<AState> {
  const c = await ctx('belge');
  const id = s(fd, 'id', 40), back = s(fd, 'back', 40);
  const r = await sql`update documents set deleted_at = null, deleted_by = null where id = ${id} and deleted_at is not null returning original_name`;
  if (r.length) await c.log('belge_geri_alindi', { belge: id, ad: r[0].original_name });
  revalidatePath(back.startsWith('/') ? back : '/belgeler');
  return { ok: 'Belge geri alındı.' };
}
export async function rereadDoc(_: AState, fd: FormData): Promise<AState> {
  await ctx('belge');
  const id = s(fd, 'id', 40);
  // Yeniden okunan belgenin içeriği değişebilir: onaylı referans işareti kaldırılır, gerekirse yeniden onaylanır.
  await sql`update documents set ai_status = 'bekliyor', approved_at = null, approved_by = null where id = ${id} and ai_status in ('okundu','hata')`;
  const r = await processDocument(id);
  revalidatePath(`/belgeler/${id}`);
  return r.error ? { error: 'Okunamadı: ' + r.error } : { ok: 'Belge yeniden okundu.' };
}

/** Yapay zekânın okuduğu değerleri elle düzeltme. */
export async function editExtracted(_: AState, fd: FormData): Promise<AState> {
  const c = await ctx('belge');
  const id = s(fd, 'id', 40);
  const [d] = await sql`select ai_data from documents where id = ${id}`;
  if (!d?.ai_data) return { error: 'Önce belge okunmalı.' };
  let data: Record<string, unknown>;
  try { data = JSON.parse(s(fd, 'data', 200000)); } catch { return { error: 'Veri okunamadı.' }; }
  if (typeof data !== 'object' || Array.isArray(data)) return { error: 'Veri geçersiz.' };
  const changed = Object.keys(data).filter(k => JSON.stringify(data[k]) !== JSON.stringify(d.ai_data[k]));
  const merged = { ...d.ai_data, ...data, _duzeltildi: true };
  await sql`update documents set ai_data = ${sql.json(merged as never)} where id = ${id}`;
  await c.log('okunan_deger_duzeltildi', { belge: id, alanlar: changed });
  revalidatePath(`/belgeler/${id}`);
  return { ok: changed.length ? `${changed.length} alan düzeltildi.` : 'Değişiklik yok.' };
}

/** Uygunluk Beyanını (Declaration) "onaylı referans" yapar: aynı tedarikçiden gelen yeni beyanlar bununla karşılaştırılır. */
export async function approveDoc(_: AState, fd: FormData): Promise<AState> {
  const c = await ctx('belge');
  const id = s(fd, 'id', 40);
  const r = await sql`update documents set approved_at = now(), approved_by = ${c.me.id} where id = ${id} and doc_type = 'UB' and ai_status = 'okundu' and deleted_at is null returning original_name`;
  if (!r.length) return { error: 'Yalnızca okunmuş Uygunluk Beyanı (Declaration) onaylanabilir.' };
  await c.log('belge_onaylandi', { belge: id, ad: r[0].original_name });
  revalidatePath(`/belgeler/${id}`);
  return { ok: 'Onaylı referans olarak işaretlendi. Aynı model(ler) için gelecek yeni uygunluk beyanları bununla karşılaştırılacak.' };
}
export async function unapproveDoc(_: AState, fd: FormData): Promise<AState> {
  const c = await ctx('belge');
  const id = s(fd, 'id', 40);
  const r = await sql`update documents set approved_at = null, approved_by = null where id = ${id} and approved_at is not null returning original_name`;
  if (r.length) await c.log('belge_onayi_kaldirildi', { belge: id, ad: r[0].original_name });
  revalidatePath(`/belgeler/${id}`);
  return { ok: 'Onaylı referans işareti kaldırıldı.' };
}

/** Yanlış türle yüklenmiş belgenin türünü değiştirir ve yeni türe göre yeniden okutur. */
export async function changeDocType(_: AState, fd: FormData): Promise<AState> {
  const c = await ctx('belge');
  const id = s(fd, 'id', 40), to = s(fd, 'type', 4);
  const t = docType(to); if (!t) return { error: 'Belge türü geçersiz.' };
  const [d] = await sql`select doc_type, mime, original_name from documents where id = ${id} and deleted_at is null`;
  if (!d) return { error: 'Belge bulunamadı.' };
  if (d.doc_type === to) return { ok: 'Belge zaten bu türde.' };
  const ai = aiSupportsType(to) && aiSupportsMime(d.mime) ? 'bekliyor' : 'desteklenmiyor';
  await sql`update documents set doc_type = ${to}, ai_status = ${ai}, ai_data = null, ai_error = null, approved_at = null, approved_by = null where id = ${id}`;
  await c.log('belge_turu_degisti', { belge: id, ad: d.original_name, eski: d.doc_type, yeni: to });
  if (ai === 'bekliyor') await processDocument(id);
  revalidatePath(`/belgeler/${id}`);
  return { ok: `Belge türü “${t.label}” olarak değiştirildi${ai === 'bekliyor' ? ' ve yeniden okundu' : ''}.` };
}
