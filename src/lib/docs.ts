import 'server-only';
import { sql } from './db';
import { getDecrypted } from './storage';
import { extract, aiSupportsType, aiSupportsMime, withAi } from './ai';
import { audit } from './audit';

/** Bir belgeyi yapay zekâ ile okur; sonucu veritabanına yazar. Aynı belge aynı anda iki kez okunmaz. */
export async function processDocument(id: string, who?: { id: string; email: string }) {
  const [d] = await sql`update documents set ai_status = 'okunuyor', ai_error = null, ai_read_at = now() where id = ${id} and deleted_at is null
    and (ai_status in ('bekliyor','hata') or (ai_status = 'okunuyor' and coalesce(ai_read_at, uploaded_at) < now() - interval '5 minutes'))
    returning id, doc_type, mime, storage_key, file_id`;
  if (!d) return { skipped: true };
  if (!aiSupportsType(d.doc_type) || !aiSupportsMime(d.mime)) {
    await sql`update documents set ai_status = 'desteklenmiyor' where id = ${id}`;
    return { skipped: true };
  }
  try {
    const buf = await getDecrypted(d.storage_key);
    const { data, model } = await withAi({ ref: `${d.doc_type} belgesi`, file_id: d.file_id, user_id: who?.id }, () => extract(d.doc_type, buf, d.mime));
    const conf = typeof data.confidence === 'number' ? Math.max(0, Math.min(1, data.confidence)) : null;
    await sql`update documents set ai_status = 'okundu', ai_data = ${sql.json(data as never)}, ai_confidence = ${conf}, ai_model = ${model}, ai_read_at = now() where id = ${id}`;
    await audit('belge_okundu', { userId: who?.id, email: who?.email, detail: { belge: id, tur: d.doc_type } });
    return { ok: true };
  } catch (e) {
    const msg = String((e as Error).message || e).slice(0, 300);
    await sql`update documents set ai_status = 'hata', ai_error = ${msg}, ai_read_at = now() where id = ${id}`;
    await audit('belge_okunamadi', { userId: who?.id, email: who?.email, detail: { belge: id, hata: msg } });
    return { error: msg };
  }
}
