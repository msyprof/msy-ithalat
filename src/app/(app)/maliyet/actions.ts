'use server';
import { revalidatePath } from 'next/cache';
import { sql } from '@/lib/db';
import { ctx, s, sn } from '@/lib/act';
import type { AState } from '@/components/ActionForm';
import { parseNum } from '@/lib/num';
import { costCat, type CostLine } from '@/lib/domain';

export async function saveCosts(_: AState, fd: FormData): Promise<AState> {
  const c = await ctx('maliyet');
  const no = s(fd, 'no', 20);
  const [f] = await sql`select id from import_files where file_no = ${no}`;
  if (!f) return { error: 'Dosya bulunamadı.' };
  const fx = sn(fd, 'fx_rate') ?? 0;
  if (!(fx >= 0) || fx > 1e6) return { error: 'Kur sıfır veya pozitif sayı olmalı.' };
  let raw: unknown;
  try { raw = JSON.parse(String(fd.get('lines') ?? '[]')); } catch { return { error: 'Masraf satırları okunamadı.' }; }
  if (!Array.isArray(raw) || raw.length > 60) return { error: 'Masraf satırları okunamadı.' };
  const lines: CostLine[] = [];
  for (const [i, r] of (raw as Record<string, unknown>[]).entries()) {
    const amount = parseNum(r?.amount, { money: true });
    if (amount === null || amount === 0) continue; // boş bırakılan satırlar kaydedilmez
    if (!Number.isFinite(amount) || amount < 0 || amount > 1e12) return { error: `${i + 1}. satırdaki tutar okunamadı (${String(r?.amount)}). Örnek: 13.500,50` };
    lines.push({ cat: costCat(String(r?.cat ?? '')).k, desc: String(r?.desc ?? '').slice(0, 120).trim(), amount: Math.round(amount * 100) / 100, cur: r?.cur === 'USD' ? 'USD' : 'TRY', include: r?.include !== false });
  }
  const v: Record<string, unknown> = { fx_rate: fx, lines: sql.json(lines as never) };
  const m = s(fd, 'alloc_method', 10); v.alloc_method = ['deger', 'agirlik', 'adet'].includes(m) ? m : 'deger';
  v.is_final = fd.get('is_final') === '1';
  v.updated_at = sql`now()`;
  await sql`insert into import_costs ${sql({ file_id: f.id, ...v } as never)} on conflict (file_id) do update set ${sql(v as never)}`;
  await c.log('maliyet_guncellendi', { dosya: no });
  revalidatePath(`/dosyalar/${no}`);
  return { ok: 'Maliyet bilgileri kaydedildi.' };
}
