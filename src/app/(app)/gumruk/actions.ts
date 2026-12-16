'use server';
import { revalidatePath } from 'next/cache';
import { ctx } from '@/lib/act';
import { checkGtip, decideGtip, type GtipCheck } from '@/lib/gtip';
import { sql } from '@/lib/db';

type In = { model: string; name: string; brand?: string; specs?: string; userCode?: string; saveSpecs?: boolean; free?: boolean };
export async function runGtipCheck(i: In): Promise<{ check?: GtipCheck; error?: string }> {
  const c = await ctx('urun');
  try {
    const clip = (x: unknown, n: number) => String(x ?? '').slice(0, n);
    const inp = { model: clip(i.model, 80).trim() || (i.free ? 'SERBEST SORGU' : ''), name: clip(i.name, 300).trim(), brand: clip(i.brand, 80).trim(), specs: clip(i.specs, 1500).trim(), userCode: clip(i.userCode, 30) };
    // Marka ve teknik özellikler ürün kartında varsa güncellenir (GTİP'e dokunulmaz)
    if (i.saveSpecs && !i.free && (inp.brand || inp.specs)) await sql`update products set brand = coalesce(nullif(${inp.brand}, ''), brand), specs = coalesce(nullif(${inp.specs}, ''), specs) where lower(model) = lower(${inp.model})`;
    const check = await checkGtip(inp, c.me.id);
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

import { dutyFor, costDefaults, obligationsFor, recognizeImage } from '@/lib/feasibility';
export async function feasibilityData(code: string, container: string) {
  await ctx('gumruk');
  const [duty, costs] = await Promise.all([dutyFor(code), costDefaults(container)]);
  return { duty, costs };
}
export async function researchObligations(code: string, name: string, specs: string, fresh = false) {
  const c = await ctx('gumruk');
  try {
    const r = await obligationsFor(code, String(name).slice(0, 300), String(specs ?? '').slice(0, 1500), c.me.id, fresh);
    if (!r.cached) await c.log('yukumluluk_arastirildi', { gtip: code });
    return { ok: r };
  } catch (e) { return { error: (e as Error).message }; }
}
export async function recognizeProduct(b64: string, mime: string) {
  const c = await ctx('gumruk');
  try { const r = await recognizeImage(String(b64), String(mime)); await c.log('fotograftan_tanima', { ad: r.name }); return { ok: r }; }
  catch (e) { return { error: (e as Error).message }; }
}
