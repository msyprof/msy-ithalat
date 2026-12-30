'use server';
import { revalidatePath } from 'next/cache';
import { sql } from '@/lib/db';
import { ctx, s, opt } from '@/lib/act';
import type { AState } from '@/components/ActionForm';

export async function decide(_: AState, fd: FormData): Promise<AState> {
  const c = await ctx('belge');
  const no = s(fd, 'no', 20), key = s(fd, 'key', 200), d = s(fd, 'decision', 10);
  const [f] = await sql`select id from import_files where file_no = ${no}`;
  if (!f) return { error: 'Dosya bulunamadı.' };
  if (d === '') await sql`delete from check_decisions where file_id = ${f.id} and check_key = ${key}`;
  else if (d === 'kabul' || d === 'sor') await sql`insert into check_decisions (file_id, check_key, decision, note, decided_by) values (${f.id}, ${key}, ${d}, ${opt(s(fd, 'note', 500))}, ${c.me.id})
    on conflict (file_id, check_key) do update set decision = excluded.decision, note = excluded.note, decided_by = excluded.decided_by, decided_at = now()`;
  else return { error: 'Geçersiz karar.' };
  await c.log('kontrol_karari', { dosya: no, kontrol: key, karar: d || 'geri_alindi' });
  revalidatePath(`/dosyalar/${no}`); revalidatePath(`/dosyalar/${no}/beyan`); revalidatePath('/kontrol'); revalidatePath('/');
  return { ok: d === 'sor' ? 'Tedarikçiye sorulacaklar listesine eklendi.' : 'Karar kaydedildi.' };
}
