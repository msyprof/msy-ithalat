'use server';
import { revalidatePath } from 'next/cache';
import { sql } from '@/lib/db';
import { ctx, sn } from '@/lib/act';
import { aiBalance } from '@/lib/ai';
import type { AState } from '@/components/ActionForm';

async function yaz(kind: 'yaz' | 'ekle', fd: FormData): Promise<AState> {
  const c = await ctx('yapayzeka'); if (c.me.role !== 'yonetici') return { error: 'Bu işlem yalnız yönetici içindir.' };
  const n = sn(fd, 'tutar', true);
  if (n == null || !(n >= 0 && n <= 10000) || (kind === 'ekle' && n === 0)) return { error: 'Tutarı dolar olarak yazın (ör. 25 ya da 18,40).' };
  const old = await aiBalance();
  if (kind === 'ekle' && !old) return { error: 'Önce Anthropic’te görünen bakiyenizi yazın.' };
  // Eklemede kalan üstüne konur ve sayaç bu andan yeniden başlar; harcama kayıtlarına dokunulmaz.
  const usd = Math.round((kind === 'ekle' ? old!.left + n : n) * 100) / 100;
  await sql`insert into app_settings (key, value, updated_by) values ('ai_bakiye', jsonb_build_object('usd', ${usd}::numeric, 'at', now()), ${c.me.id}) on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`;
  await c.log('ai_bakiye_guncellendi', { islem: kind === 'ekle' ? 'eklendi' : 'yazıldı', tutar: n, bakiye: usd });
  revalidatePath('/yapay-zeka'); revalidatePath('/');
  return { ok: `Kaydedildi. Kalan bakiye ${usd.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} $.` };
}
/** Anthropic sayfasında görünen bakiye. */
export async function setBalance(_: AState, fd: FormData): Promise<AState> { return yaz('yaz', fd); }
/** Yeni satın alınan kredi. */
export async function addCredit(_: AState, fd: FormData): Promise<AState> { return yaz('ekle', fd); }
