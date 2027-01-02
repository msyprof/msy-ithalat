'use server';
import { revalidatePath } from 'next/cache';
import { sql } from '@/lib/db';
import { ctx, s, sd } from '@/lib/act';
import type { AState } from '@/components/ActionForm';

/** Uygunluk beyanı taslağı: model bazında düzeltilen alanlar ve beyan tarihi; ithalatçı bilgileri ortak ayar olarak saklanır. */
export async function saveDraft(_: AState, fd: FormData): Promise<AState> {
  const c = await ctx('dosya');
  const no = s(fd, 'no', 20), model = s(fd, 'model', 100);
  const [f] = await sql`select id, file_no from import_files where file_no = ${no}`;
  if (!f || !model) return { error: 'Dosya veya model bulunamadı.' };
  let fields: Record<string, unknown> = {}; let imp: Record<string, unknown> = {};
  try { fields = JSON.parse(s(fd, 'fields', 20000) || '{}'); imp = JSON.parse(s(fd, 'importer', 4000) || '{}'); } catch { return { error: 'Form verisi okunamadı.' }; }
  const date = sd(fd, 'doc_date');
  await sql`insert into doc_drafts (file_id, model, doc_date, fields, updated_by) values (${f.id}, ${model}, ${date}, ${sql.json(fields as never)}, ${c.me.id})
    on conflict (file_id, model) do update set doc_date = excluded.doc_date, fields = excluded.fields, updated_by = excluded.updated_by, updated_at = now()`;
  const clean = Object.fromEntries(['unvan', 'adres', 'tel', 'eposta', 'web', 'vergi', 'teknik'].map(k => [k, String(imp[k] ?? '').slice(0, 300)]));
  await sql`insert into app_settings (key, value, updated_by) values ('ithalatci', ${sql.json(clean)}, ${c.me.id}) on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`;
  await c.log('beyan_taslagi_kaydedildi', { dosya: no, model, tarih: date });
  revalidatePath(`/dosyalar/${no}/beyan`);
  return { ok: 'Taslak kaydedildi.' };
}
