'use server';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { sql } from '@/lib/db';
import { ctx, s } from '@/lib/act';
import { applyRow, trial } from '@/lib/oto-mevzuat';
import { signRadar } from '@/lib/radar';
import { refreshRegs } from '@/lib/files';
import { todayIst } from '@/lib/domain';
import type { AState } from '@/components/ActionForm';

async function admin() { const c = await ctx('gumruk'); if (c.me.role !== 'yonetici') throw new Error('Bu işlem yalnız yönetici içindir.'); return c; }

/** Sınamayı geçemeyen listeyi yönetici onaylar ya da reddeder. */
export async function otoKarar(_: AState, fd: FormData): Promise<AState> {
  const c = await admin(); const id = Number(fd.get('id')), ok = fd.get('karar') === 'onay'; if (!Number.isInteger(id)) return { error: 'Geçersiz kayıt.' };
  const [x] = await sql`select kind, ref, effective from oto_yukleme where id = ${id} and status = 'onay'`; if (!x) return { error: 'Kayıt bulunamadı veya karar verilmiş.' };
  if (!ok) { await sql`update oto_yukleme set status = 'reddedildi', updated_at = now() where id = ${id}`; await c.log('oto_liste_reddedildi', { tur: x.kind, no: x.ref }); revalidatePath('/gumruk'); return { ok: 'Reddedildi. Eski liste kullanılmaya devam ediyor.' }; }
  if (x.kind === 'yonetmelik' && !x.effective) return { error: 'Yürürlük tarihi okunamadığı için uygulanamaz. Metni açıp müşavirinize sorun.' };
  try { const m = await applyRow(id); await refreshRegs(true); await c.log('oto_liste_onaylandi', { tur: x.kind, no: x.ref }); revalidatePath('/gumruk'); return { ok: m }; } catch (e) { return { error: (e as Error).message }; }
}

/** Okuma doğruluğunu denemek için yüklü bir tebliği yeniden okur; hiçbir listeyi değiştirmez. */
export async function otoDene(_: AState, fd: FormData): Promise<AState> {
  const c = await admin(); const id = s(fd, 'ref', 10); if (!/^\d{4}\/\d{1,2}$/.test(id)) return { error: 'Tebliğ seçin.' };
  await c.log('oto_liste_denendi', { no: id });
  if (/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? '') || process.env.AI_INLINE === '1') { await trial(id); revalidatePath('/gumruk'); return { ok: 'Deneme bitti; sonuç listede.' }; }
  const h = await headers(), host = h.get('x-forwarded-host') ?? h.get('host'), day = todayIst();
  try { const r = await fetch(`https://${host}/.netlify/functions/radar-background`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ day, sig: signRadar(day), dene: id }), signal: AbortSignal.timeout(8000) }); if (!r.ok && r.status !== 202) return { error: `Başlatılamadı (${r.status}).` }; } catch { return { error: 'Başlatılamadı. Tekrar deneyin.' }; }
  return { ok: 'Deneme başladı. 1-3 dakika sonra sayfayı yenileyin.' };
}
