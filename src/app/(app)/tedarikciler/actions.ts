'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { sql } from '@/lib/db';
import { ctx, s, opt } from '@/lib/act';
import type { AState } from '@/components/ActionForm';

export async function saveSupplier(_: AState, fd: FormData): Promise<AState> {
  const c = await ctx('tedarikci');
  const id = s(fd, 'id', 40);
  const v = { name: s(fd, 'name', 200), short_name: s(fd, 'short_name', 40), city: opt(s(fd, 'city', 100)), country: s(fd, 'country', 60) || 'Çin',
    contact_name: opt(s(fd, 'contact_name', 100)), email: opt(s(fd, 'email', 200)), phone: opt(s(fd, 'phone', 60)), bank_info: opt(s(fd, 'bank_info', 1000)),
    product_groups: opt(s(fd, 'product_groups', 300)), notes: opt(s(fd, 'notes', 2000)) };
  if (v.name.length < 2 || v.short_name.length < 2) return { error: 'Firma unvanı ve kısa ad gerekli.' };
  if (v.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) return { error: 'E-posta adresi geçersiz.' };
  try {
    if (id) {
      await sql`update suppliers set ${sql(v)} where id = ${id}`;
      await c.log('tedarikci_guncellendi', { tedarikci: v.short_name });
    } else {
      await sql`insert into suppliers ${sql(v)}`;
      await c.log('tedarikci_eklendi', { tedarikci: v.short_name });
    }
  } catch (e) {
    if (String(e).includes('suppliers_short_uq')) return { error: 'Bu kısa adla başka bir tedarikçi var.' };
    throw e;
  }
  revalidatePath('/tedarikciler');
  redirect('/tedarikciler');
}
