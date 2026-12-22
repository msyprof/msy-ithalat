'use server';
import { redirect } from 'next/navigation';
import { sql } from '@/lib/db';
import { ctx, s, sn, opt } from '@/lib/act';
import type { AState } from '@/components/ActionForm';

export async function saveProduct(_: AState, fd: FormData): Promise<AState> {
  const c = await ctx('urun');
  const id = s(fd, 'id', 40);
  const v = { supplier_id: opt(s(fd, 'supplier_id', 40)), model: s(fd, 'model', 80).toUpperCase(), description: s(fd, 'description', 300),
    gtip: opt(s(fd, 'gtip', 20)), unit_weight_kg: sn(fd, 'unit_weight_kg'), units_per_carton: sn(fd, 'units_per_carton'), notes: opt(s(fd, 'notes', 2000)), brand: opt(s(fd, 'brand', 80)), carton_kg: sn(fd, 'carton_kg'), carton_dims: opt(s(fd, 'carton_dims', 40)), specs: opt(s(fd, 'specs', 1500)), sale_price: sn(fd, 'sale_price', true),
    required_directives: [...new Set([...fd.getAll('dir').map(String), ...s(fd, 'dir_other', 500).split(/[,;\n]/)].map(x => x.trim()).filter(Boolean))].slice(0, 20) };
  if (!v.model || !v.description) return { error: 'Model ve açıklama gerekli.' };
  if (v.gtip && !/^[\d.\s]{4,20}$/.test(v.gtip)) return { error: 'GTİP yalnızca rakam ve nokta içermeli (ör. 8467.21.10.00.00).' };
  if (v.sale_price !== null && !(v.sale_price >= 0)) return { error: 'Satış fiyatı sayı olmalı.' };
  if ((v.unit_weight_kg !== null && !(v.unit_weight_kg >= 0)) || (v.units_per_carton !== null && !Number.isInteger(v.units_per_carton))) return { error: 'Ağırlık ve koli içi adet sayı olmalı.' };
  try {
    if (id) {
      // GTİP elle değiştirildiyse önceki onay geçersiz olur (kod kullanıcı onayı olmadan değişmez, onay da kendiliğinden devam etmez)
      const [old] = await sql`select gtip from products where id = ${id}`;
      const dg = (x: unknown) => String(x ?? '').replace(/\D/g, '');
      if (old && dg(old.gtip) !== dg(v.gtip)) Object.assign(v, { gtip_approved_at: null, gtip_check_id: null, gtip_version_id: null });
      await sql`update products set ${sql(v)} where id = ${id}`; await c.log('urun_guncellendi', { model: v.model }); }
    else { await sql`insert into products ${sql(v)}`; await c.log('urun_eklendi', { model: v.model }); }
  } catch (e) { if (String(e).includes('products_model_uq')) return { error: 'Bu model zaten kayıtlı.' }; throw e; }
  redirect('/urunler');
}
