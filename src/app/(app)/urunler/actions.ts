'use server';
import { redirect } from 'next/navigation';
import { sql } from '@/lib/db';
import { ctx, s, sn, opt } from '@/lib/act';
import type { AState } from '@/components/ActionForm';

export async function saveProduct(_: AState, fd: FormData): Promise<AState> {
  const c = await ctx('urun');
  const id = s(fd, 'id', 40);
  const v = { supplier_id: opt(s(fd, 'supplier_id', 40)), model: s(fd, 'model', 80).toUpperCase(), description: s(fd, 'description', 300),
    gtip: opt(s(fd, 'gtip', 20)), unit_weight_kg: sn(fd, 'unit_weight_kg'), units_per_carton: sn(fd, 'units_per_carton'), notes: opt(s(fd, 'notes', 2000)),
    required_directives: [...new Set([...fd.getAll('dir').map(String), ...s(fd, 'dir_other', 500).split(/[,;\n]/)].map(x => x.trim()).filter(Boolean))].slice(0, 20) };
  if (!v.model || !v.description) return { error: 'Model ve açıklama gerekli.' };
  if (v.gtip && !/^[\d.\s]{4,20}$/.test(v.gtip)) return { error: 'GTİP yalnızca rakam ve nokta içermeli (ör. 8467.21.10.00.00).' };
  if ((v.unit_weight_kg !== null && !(v.unit_weight_kg >= 0)) || (v.units_per_carton !== null && !Number.isInteger(v.units_per_carton))) return { error: 'Ağırlık ve koli içi adet sayı olmalı.' };
  try {
    if (id) { await sql`update products set ${sql(v)} where id = ${id}`; await c.log('urun_guncellendi', { model: v.model }); }
    else { await sql`insert into products ${sql(v)}`; await c.log('urun_eklendi', { model: v.model }); }
  } catch (e) { if (String(e).includes('products_model_uq')) return { error: 'Bu model zaten kayıtlı.' }; throw e; }
  redirect('/urunler');
}
