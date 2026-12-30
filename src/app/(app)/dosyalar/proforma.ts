'use server';
// Yeni dosya: proforma önce okunur, kalemler ondan doldurulur. Dosya kaydedilince belge ve okunan bilgiler dosyaya eklenir; yeniden okutulmaz.
import { createHash, randomUUID } from 'node:crypto';
import { ctx } from '@/lib/act';
import { uploadUrl, getRaw, delRaw, putEncrypted, sniff, MAX_UPLOAD } from '@/lib/storage';
import { aiSupportsMime, extract, withAi } from '@/lib/ai';
import { seal, unseal } from '@/lib/upload-token';

export type Draft = { key: string; name: string; mime: string; size: number; sha: string; data: Record<string, unknown>; model: string; user: string; exp: number };
type Tmp = { tmp: string; name: string; user: string; exp: number };

export async function draftUpload(name: string, size: number): Promise<{ url?: string; token?: string; error?: string }> {
  const c = await ctx('dosya');
  if (!(size > 0 && size <= MAX_UPLOAD)) return { error: 'Dosya en fazla 25 MB olabilir.' };
  const tmp = `tmp/${randomUUID()}`;
  return { url: await uploadUrl(tmp), token: seal('taslak-yukle', { tmp, name: String(name).slice(0, 200), user: c.me.id, exp: Date.now() + 15 * 60_000 } satisfies Tmp) };
}
/** Proformayı okur. `old`: aynı ekranda önce okunan taslak; yenisi gelince depodan silinir. */
export async function readProforma(token: string, old?: string): Promise<{ data?: Record<string, unknown>; draft?: string; error?: string }> {
  const c = await ctx('dosya');
  const t = unseal<Tmp>('taslak-yukle', token); if (!t || t.user !== c.me.id) return { error: 'Yükleme doğrulanamadı, yeniden seçin.' };
  let buf: Buffer; try { buf = await getRaw(t.tmp); } catch { return { error: 'Yüklenen dosya bulunamadı.' }; }
  await delRaw(t.tmp);
  if (buf.length > MAX_UPLOAD) return { error: 'Dosya çok büyük.' };
  const kind = sniff(buf, t.name);
  if (!kind || !aiSupportsMime(kind.mime)) return { error: 'Bu dosya türü okunamıyor. PDF, fotoğraf ya da .xlsx yükleyin (eski .xls ise Excel’de .xlsx olarak kaydedin).' };
  try {
    const { data, model } = await withAi({ ref: 'Proforma (yeni dosya)', user_id: c.me.id }, () => extract('PI', buf, kind.mime));
    if (!Array.isArray(data.items) || !data.items.length) return { error: 'Belgede ürün kalemi bulunamadı. Proforma olduğundan emin olun ya da kalemleri elle girin.' };
    // Model numarası yazmayan satırda ürün adı model yerine geçer; kalem ile belge sonradan karşılaştırılabilsin.
    const items = data.items as Record<string, unknown>[];
    data.items = items.map(i => String(i.model ?? '').trim() ? i : { ...i, model: String(i.description ?? '').trim().slice(0, 40).toUpperCase(), modelsiz: true });
    const key = `belge/taslak/${randomUUID()}`; await putEncrypted(key, buf);
    const o = old ? unseal<Draft>('taslak', old) : null; if (o && o.user === c.me.id) await delRaw(o.key).catch(() => {});
    await c.log('proforma_okundu', { ad: t.name, kalem: items.length });
    return { data, draft: seal('taslak', { key, name: t.name, mime: kind.mime, size: buf.length, sha: createHash('sha256').update(buf).digest('hex'), data, model, user: c.me.id, exp: Date.now() + 12 * 3600_000 } satisfies Draft) };
  } catch (e) { return { error: 'Proforma okunamadı: ' + String((e as Error).message).slice(0, 250) }; }
}
