'use server';
import { revalidatePath } from 'next/cache';
import { sql } from '@/lib/db';
import { ctx, s, sn } from '@/lib/act';
import type { AState } from '@/components/ActionForm';

export async function saveCosts(_: AState, fd: FormData): Promise<AState> {
  const c = await ctx('maliyet');
  const no = s(fd, 'no', 20);
  const [f] = await sql`select id from import_files where file_no = ${no}`;
  if (!f) return { error: 'Dosya bulunamadı.' };
  const keys = ['freight_usd', 'insurance_usd', 'bank_usd', 'fx_rate', 'duty_try', 'broker_try', 'transport_try', 'other_try'] as const;
  const v: Record<string, unknown> = {};
  for (const k of keys) { const x = sn(fd, k, k !== 'fx_rate') ?? 0; if (!(x >= 0) || x > 1e12) return { error: 'Tutarlar sıfır veya pozitif sayı olmalı.' }; v[k] = x; }
  const m = s(fd, 'alloc_method', 10); v.alloc_method = ['deger', 'agirlik', 'adet'].includes(m) ? m : 'deger';
  v.is_final = fd.get('is_final') === '1';
  v.updated_at = sql`now()`;
  await sql`insert into import_costs ${sql({ file_id: f.id, ...v } as never)} on conflict (file_id) do update set ${sql(v as never)}`;
  await c.log('maliyet_guncellendi', { dosya: no });
  revalidatePath(`/dosyalar/${no}`);
  return { ok: 'Maliyet bilgileri kaydedildi.' };
}
