'use server';
import { revalidatePath } from 'next/cache';
import { sql } from '@/lib/db';
import { ctx, s, sn, sd, opt } from '@/lib/act';
import type { AState } from '@/components/ActionForm';

export async function savePayment(_: AState, fd: FormData): Promise<AState> {
  const c = await ctx('odeme');
  const id = s(fd, 'id', 40), no = s(fd, 'no', 20);
  const amount = sn(fd, 'amount', true);
  if (amount === null || !(amount >= 0)) return { error: 'Tutar geçersiz.' };
  const paid = fd.get('paid') === '1';
  const paid_at = paid ? (sd(fd, 'paid_at') ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date())) : null;
  const doc = s(fd, 'document_id', 40);
  const v = { amount, due_date: sd(fd, 'due_date'), paid_at, bank_ref: opt(s(fd, 'bank_ref', 80)), document_id: /^[0-9a-f-]{36}$/.test(doc) ? doc : null, notes: opt(s(fd, 'notes', 500)) };
  if (id) {
    const r = await sql`update payments p set ${sql(v)} from import_files f where p.id = ${id} and f.id = p.file_id and f.file_no = ${no} returning p.kind`;
    if (!r.length) return { error: 'Ödeme bulunamadı.' };
    await c.log('odeme_guncellendi', { dosya: no, tur: r[0].kind, tutar: amount, odendi: paid_at });
  } else {
    const [f] = await sql`select id from import_files where file_no = ${no}`;
    if (!f) return { error: 'Dosya bulunamadı.' };
    await sql`insert into payments ${sql({ ...v, file_id: f.id, kind: 'diger' })}`;
    await c.log('odeme_eklendi', { dosya: no, tutar: amount });
  }
  revalidatePath(`/dosyalar/${no}`);
  return { ok: 'Ödeme kaydedildi.' };
}
