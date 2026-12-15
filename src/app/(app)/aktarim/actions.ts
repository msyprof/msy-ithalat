'use server';
import { sql } from '@/lib/db';
import { ctx } from '@/lib/act';
import { nextFileNo } from '@/lib/files';

export async function createHistoric(supplierId: string, title: string, year: number) {
  const c = await ctx('aktarim');
  if (!/^[0-9a-f-]{36}$/.test(supplierId)) return { error: 'Tedarikçi seçin.' };
  const t = String(title).trim().slice(0, 200); if (t.length < 2) return { error: 'Konu yazın.' };
  const y = Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : new Date().getFullYear();
  const file_no = await nextFileNo(y);
  const [f] = await sql`insert into import_files (file_no, supplier_id, title, status, customs_stage, is_historic, notes) values (${file_no}, ${supplierId}, ${t}, 6, 6, true, 'Eski kayıt aktarımıyla oluşturuldu') returning id`;
  await sql`insert into import_costs (file_id) values (${f.id})`;
  await c.log('dosya_olusturuldu', { dosya: file_no, aktarim: true });
  return { file_no };
}
export async function existingFiles() {
  await ctx('aktarim');
  return (await sql`select file_no, title from import_files order by file_no desc`).map(r => ({ file_no: r.file_no as string, title: r.title as string }));
}
export async function logBatch(root: string, count: number, ok: number) {
  const c = await ctx('aktarim');
  await sql`insert into import_batches (created_by, root_name, file_count, status) values (${c.me.id}, ${String(root).slice(0, 200)}, ${count}, 'tamamlandi')`;
  await c.log('aktarim_yapildi', { klasor: root, dosya_sayisi: count, basarili: ok });
}
