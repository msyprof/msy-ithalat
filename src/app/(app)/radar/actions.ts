'use server';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { sql } from '@/lib/db';
import { ctx, s, sn, sd, opt } from '@/lib/act';
import { runRadar, signRadar } from '@/lib/radar';
import { todayIst } from '@/lib/domain';
import type { AState } from '@/components/ActionForm';

async function admin() { const c = await ctx('radar'); if (c.me.role !== 'yonetici') throw new Error('Bu işlem yalnız yönetici içindir.'); return c; }

/** Taramayı başlatır. Canlıda Netlify arka plan fonksiyonuna devreder; yerel/testte hemen çalıştırır. */
export async function startScan(_: AState, fd: FormData): Promise<AState> {
  const c = await ctx('radar');
  const skipNews = fd.get('haber') !== '1';
  await c.log('radar_tarama_baslatildi', { haber: !skipNews });
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? '') || process.env.AI_INLINE === '1';
  if (local) { const r = await runRadar({ skipNews }); revalidatePath('/radar'); return r.ok ? { ok: 'Tarama tamamlandı.' } : { error: [...(r.errors ?? []), ...r.log].join(' · ') }; }
  const h = await headers(); const host = h.get('x-forwarded-host') ?? h.get('host'); const day = todayIst();
  try {
    const r = await fetch(`https://${host}/.netlify/functions/radar-background`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ day, sig: signRadar(day), skipNews }), signal: AbortSignal.timeout(8000) });
    if (!r.ok && r.status !== 202) return { error: `Tarama başlatılamadı (${r.status}).` };
  } catch { return { error: 'Tarama başlatılamadı. Tekrar deneyin.' }; }
  return { ok: 'Tarama başladı. 1-3 dakika sonra sayfayı yenileyin.' };
}

export async function markSeen(_: AState, fd: FormData): Promise<AState> {
  const c = await ctx('radar');
  const ids = fd.getAll('id').map(x => Number(x)).filter(n => Number.isInteger(n) && n > 0).slice(0, 200);
  if (!ids.length) return { error: 'Uyarı seçilmedi.' };
  await sql`update radar_events set seen_at = now(), seen_by = ${c.me.id} where id = any(${ids}) and seen_at is null`;
  await c.log('radar_uyari_goruldu', { adet: ids.length });
  revalidatePath('/radar'); revalidatePath('/');
  return { ok: 'İşaretlendi.' };
}

export async function addQuote(_: AState, fd: FormData): Promise<AState> {
  const c = await ctx('radar');
  const v = { kind: 'teklif', quote_date: sd(fd, 'quote_date'), valid_until: sd(fd, 'valid_until'), forwarder: s(fd, 'forwarder', 120), pol: s(fd, 'pol', 60), pod: s(fd, 'pod', 60),
    container: s(fd, 'container', 10), amount_usd: sn(fd, 'amount_usd', true), transit_days: sn(fd, 'transit_days'), note: opt(s(fd, 'note', 300)), created_by: c.me.id };
  if (!v.quote_date || !v.forwarder || !v.pol || !v.pod || !['20DC', '40DC', '40HC'].includes(v.container)) return { error: 'Teklif tarihi, firma, yükleme ve varış limanı ile konteyner tipi gerekli.' };
  if (!(v.amount_usd != null && v.amount_usd > 0)) return { error: 'Tutar (USD) gerekli.' };
  if (v.transit_days != null && !(Number.isInteger(v.transit_days) && v.transit_days > 0 && v.transit_days < 120)) return { error: 'Transit süresi gün olarak yazılmalı.' };
  if (v.valid_until && v.valid_until < v.quote_date) return { error: 'Geçerlilik tarihi teklif tarihinden önce olamaz.' };
  await sql`insert into freight_quotes ${sql(v)}`;
  await c.log('navlun_teklifi_eklendi', { firma: v.forwarder, tutar: v.amount_usd, konteyner: v.container });
  revalidatePath('/radar');
  return { ok: 'Teklif kaydedildi. Bir sonraki taramada önceki teklifle karşılaştırılır.' };
}

export async function deleteQuote(_: AState, fd: FormData): Promise<AState> {
  const c = await admin();
  const id = Number(fd.get('id')); if (!Number.isInteger(id)) return { error: 'Geçersiz kayıt.' };
  const [q] = await sql`delete from freight_quotes where id = ${id} returning forwarder, amount_usd`;
  if (q) await c.log('navlun_teklifi_silindi', { firma: q.forwarder, tutar: q.amount_usd });
  revalidatePath('/radar');
  return { ok: 'Silindi.' };
}

export async function saveBudget(_: AState, fd: FormData): Promise<AState> {
  const c = await admin();
  const limit = sn(fd, 'aylik_usd', true);
  if (limit == null || !(limit >= 0 && limit <= 1000)) return { error: 'Aylık bütçe 0 ile 1000 $ arasında olmalı (0 = sınırsız).' };
  const v = { aylik_usd: limit, tum_isleri_durdur: fd.get('tum_isleri_durdur') === '1' };
  await sql`insert into app_settings (key, value, updated_by) values ('ai_butce', ${sql.json(v)}, ${c.me.id}) on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`;
  await c.log('radar_ayar_guncellendi', v);
  revalidatePath('/radar');
  return { ok: 'Kaydedildi.' };
}
