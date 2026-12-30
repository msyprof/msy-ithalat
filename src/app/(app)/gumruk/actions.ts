'use server';
import { revalidatePath } from 'next/cache';
import { ctx } from '@/lib/act';
import { checkGtip, decideGtip, previousCheck, type GtipCheck } from '@/lib/gtip';
import { withAi } from '@/lib/ai';
import { sql } from '@/lib/db';

type In = { model: string; name: string; brand?: string; specs?: string; userCode?: string; saveSpecs?: boolean; free?: boolean };
export async function runGtipCheck(i: In): Promise<{ check?: GtipCheck; error?: string }> {
  const c = await ctx('urun');
  try {
    const clip = (x: unknown, n: number) => String(x ?? '').slice(0, n);
    const inp = { model: clip(i.model, 80).trim() || (i.free ? 'SERBEST SORGU' : ''), name: clip(i.name, 300).trim(), brand: clip(i.brand, 80).trim(), specs: clip(i.specs, 1500).trim(), userCode: clip(i.userCode, 30) };
    // Marka ve teknik özellikler ürün kartında varsa güncellenir (GTİP'e dokunulmaz)
    if (i.saveSpecs && !i.free && (inp.brand || inp.specs)) await sql`update products set brand = coalesce(nullif(${inp.brand}, ''), brand), specs = coalesce(nullif(${inp.specs}, ''), specs) where lower(model) = lower(${inp.model})`;
    const check = await withAi({ ref: `GTİP kontrolü: ${inp.model || inp.name}`, user_id: c.me.id }, () => checkGtip(inp, c.me.id));
    await c.log('gtip_kontrol', { model: inp.model, sonuc: check.result, kod: check.user_code ?? check.suggested_code });
    return { check };
  } catch (e) { return { error: (e as Error).message }; }
}

export async function decideGtipAction(checkId: string, decision: 'onaylandi' | 'kendi_kodu', code: string, note = ''): Promise<{ ok?: string; code?: string; error?: string }> {
  const c = await ctx('urun');
  if (!/^[0-9a-f-]{36}$/.test(checkId) || !['onaylandi', 'kendi_kodu'].includes(decision)) return { error: 'Geçersiz istek.' };
  try {
    const r = await decideGtip(checkId, decision, code, String(note ?? ''), c.me.id);
    await c.log(decision === 'onaylandi' ? 'gtip_onaylandi' : 'gtip_kendi_kodu', { model: r.model, kod: r.code, gerekce: note || undefined });
    revalidatePath('/urunler'); revalidatePath('/gumruk');
    return { ok: decision === 'onaylandi' ? `${r.model} için ${r.code} onaylı GTİP olarak kaydedildi.` : `${r.model} için ${r.code} gerekçenizle kaydedildi.`, code: r.code };
  } catch (e) { return { error: (e as Error).message }; }
}

export async function resolveAlert(fd: FormData) {
  const c = await ctx('gumruk');
  const id = String(fd.get('id') ?? '');
  if (!/^[0-9a-f-]{36}$/.test(id)) return;
  await sql`update tariff_alerts set resolved_at = now(), resolved_by = ${c.me.id} where id = ${id} and resolved_at is null`;
  await c.log('tarife_uyarisi_kapatildi', { id });
  revalidatePath('/gumruk');
}

import { dutyFor, costDefaults, obligationsFor, recognizeImage, tcmbUsd, productDefaults, ugdFor } from '@/lib/feasibility';
import { measuresFor } from '@/lib/measures';
export async function measuresCheck(code: string) { await ctx('gumruk'); try { return { ok: await measuresFor(code) }; } catch (e) { return { error: (e as Error).message }; } }
export async function ugdCheck(code: string) { await ctx('gumruk'); try { return { ok: await ugdFor(code) }; } catch (e) { return { error: (e as Error).message }; } }
export async function feasibilityData(code: string, container: string, model = '') {
  await ctx('gumruk');
  // Her kaynak ayrı: biri hata verirse diğerleri yine gelir; hata ekranda adıyla gösterilir
  const errors: string[] = [];
  // Her kaynağa 7 sn süre sınırı: biri cevap vermezse (ör. TCMB) diğerleri yine gelir, sayfa askıda kalmaz
  const limit = <T,>(p: Promise<T>, ms = 7000) => Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('zaman aşımı (kaynak cevap vermedi)')), ms))]);
  const safe = async <T,>(label: string, f: () => Promise<T>, fb: T): Promise<T> => { try { return await limit(f()); } catch (e) { console.error('fizibilite', label, e); errors.push(`${label}: ${String((e as Error).message ?? e).slice(0, 160)}`); return fb; } };
  // Veritabanı sorguları SIRAYLA: Supabase bağlantı havuzu tek bağlantıda aynı anda gönderilen (pipeline) sorgularda takılıyor.
  // TCMB kuru veritabanına bağlı olmadığından paralel alınır.
  const fxP = safe('TCMB kuru', () => tcmbUsd(), null);
  const duty = await safe('Vergi oranları', () => dutyFor(code), { gv: null, igv: null, gvSet: null, igvSet: null });
  const costs = await safe('Masraf geçmişi', () => costDefaults(container), { avg: {}, avgUsd: {}, files: 0, sameType: false });
  const product = await safe('Ürün bilgisi', () => productDefaults(model), null);
  const measures = await safe('Damping/gözetim listeleri', () => measuresFor(code), null);
  const fx = await fxP;
  return { duty, costs, fx, product, measures, errors };
}
export async function researchObligations(code: string, name: string, specs: string, fresh = false) {
  const c = await ctx('gumruk');
  try {
    const r = await withAi({ ref: `Yükümlülük: ${code} ${String(name).slice(0, 60)}`, user_id: c.me.id }, () => obligationsFor(code, String(name).slice(0, 300), String(specs ?? '').slice(0, 1500), c.me.id, fresh));
    if (!r.cached) await c.log('yukumluluk_arastirildi', { gtip: code });
    return { ok: r };
  } catch (e) { return { error: (e as Error).message }; }
}
export async function recognizeProduct(b64: string, mime: string) {
  const c = await ctx('gumruk');
  try { const r = await withAi({ ref: 'Fotoğraftan ürün tanıma', user_id: c.me.id }, () => recognizeImage(String(b64), String(mime))); await c.log('fotograftan_tanima', { ad: r.name }); return { ok: r }; }
  catch (e) { return { error: (e as Error).message }; }
}

const FEAS_KEYS = ['ct', 'price', 'upc', 'ckg', 'dim', 'fr', 'ins', 'bank', 'fx', 'gv', 'igv', 'dmp', 'dmpu', 'liman', 'antrepo', 'musavir', 'tse', 'nakliye', 'diger'];
/** Konteyner fizibilitesi girişlerini sorgu kaydına yazar (yalnızca bilinen alanlar, kısa metin). */
export async function saveFeas(checkId: string, values: Record<string, string>) {
  await ctx('gumruk');
  if (!/^[0-9a-f-]{36}$/.test(checkId)) return;
  const v: Record<string, string> = {};
  for (const k of FEAS_KEYS) if (values?.[k] != null) v[k] = String(values[k]).slice(0, 40);
  await sql`update gtip_checks set feas = ${sql.json(v as never)} where id = ${checkId}`;
}

import { headers } from 'next/headers';
import { createJob, runJob, signJob, type JobKind } from '@/lib/jobs';
/** İşi başlatır. Canlıda Netlify arka plan fonksiyonuna devreder (süre sınırı yok); yerel/testte hemen çalıştırır. */
async function startJob(kind: JobKind, input: Record<string, unknown>, userId: string): Promise<{ jobId?: string; error?: string }> {
  const id = await createJob(kind, input, userId);
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? '') || process.env.AI_INLINE === '1';
  if (local) { await runJob(id); return { jobId: id }; }
  const h = await headers(); const host = h.get('x-forwarded-host') ?? h.get('host');
  try {
    const r = await fetch(`https://${host}/.netlify/functions/ai-job-background`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, sig: signJob(id) }), signal: AbortSignal.timeout(8000) });
    if (!r.ok && r.status !== 202) return { error: `Arka plan işi başlatılamadı (${r.status}).` };
  } catch { return { error: 'Arka plan işi başlatılamadı. Tekrar deneyin.' }; }
  return { jobId: id };
}
/** İşin durumunu döndürür (yalnızca işi başlatan kullanıcı görebilir). */
export async function pollJob(id: string) {
  const c = await ctx('gumruk');
  if (!/^[0-9a-f-]{36}$/.test(id)) return { status: 'hata', error: 'Geçersiz iş.' };
  const [j] = await sql`select status, result, error, created_at from ai_jobs where id = ${id} and user_id = ${c.me.id}`;
  if (!j) return { status: 'hata', error: 'İş bulunamadı.' };
  if (j.status === 'bekliyor' && Date.now() - new Date(j.created_at).getTime() > 60_000) return { status: 'hata', error: 'İş başlatılamadı. Tekrar deneyin.' };
  return { status: j.status as string, result: j.result, error: j.error as string | null };
}
export async function startGtipJob(i: { model: string; name: string; brand?: string; specs?: string; userCode?: string; saveSpecs?: boolean; free?: boolean; fresh?: boolean }): Promise<{ jobId?: string; error?: string; done?: GtipCheck }> {
  const c = await ctx('urun');
  const clip = (x: unknown, n: number) => String(x ?? '').slice(0, n);
  const inp = { fresh: !!i.fresh, model: clip(i.model, 80).trim() || (i.free ? 'SERBEST SORGU' : ''), name: clip(i.name, 300).trim(), brand: clip(i.brand, 80).trim(), specs: clip(i.specs, 1500).trim(), userCode: clip(i.userCode, 30) };
  if (!inp.model || !inp.name) return { error: 'GTİP kontrolü için model ve ürün adı gerekli.' };
  if (i.saveSpecs && !i.free && (inp.brand || inp.specs)) await sql`update products set brand = coalesce(nullif(${inp.brand}, ''), brand), specs = coalesce(nullif(${inp.specs}, ''), specs) where lower(model) = lower(${inp.model})`;
  if (!i.free && !i.fresh) { const o = await previousCheck(inp, c.me.id).catch(() => null); if (o) return { done: o }; }
  await c.log('gtip_kontrol', { model: inp.model });
  return startJob('gtip', inp, c.me.id);
}
export async function startObligationsJob(code: string, name: string, specs: string, fresh = false): Promise<{ jobId?: string; error?: string; cached?: Awaited<ReturnType<typeof obligationsFor>> }> {
  const c = await ctx('gumruk');
  // 30 gün içinde aynı GTİP için araştırma varsa hemen döndür
  if (!fresh) { const [x] = await sql`select 1 from gtip_obligations where code = ${String(code).replace(/\D/g, '')} and created_at > now() - interval '30 days' and created_at > '2026-12-17T00:30:00Z' and extra is not null limit 1`; if (x) { const r = await researchObligations(code, name, specs, false); return r.ok ? { cached: r.ok } : { error: r.error }; } }
  await c.log('yukumluluk_arastirildi', { gtip: code });
  return startJob('yukumluluk', { code: String(code).slice(0, 20), name: String(name).slice(0, 300), specs: String(specs ?? '').slice(0, 1500), fresh }, c.me.id);
}
export async function startPhotoJob(b64: string, mime: string) {
  const c = await ctx('gumruk');
  if (!/^image\/(jpeg|png|webp)$/.test(mime) || String(b64).length > 7_000_000) return { error: 'Fotoğraf uygun değil (JPG/PNG, en fazla ~5 MB).' };
  await c.log('fotograftan_tanima', {});
  return startJob('foto', { b64: String(b64), mime }, c.me.id);
}
