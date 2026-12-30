import 'server-only';
import { sql } from './db';
import { coversModel, type ModelSlots } from './models';
import { todayIst } from './domain';

export type Prior = Record<string, { id: string; name: string; file_no: string; expiry: string | null }>;
/** CE belgesi olmayan kalemler için, aynı tedarikçinin önceki dosyalarında o modeli yazan ve süresi geçmemiş en yeni CE belgesi. */
export async function priorCe(fileId: string, supplierId: string, slots: ModelSlots[]): Promise<Prior> {
  const need = slots.filter(s => !s.slots.CE.docs.length && !s.slots.CE.pending && !s.slots.CE.opt).map(s => s.model); const out: Prior = {};
  if (!need.length) return out;
  const docs = await sql`select d.id, d.original_name, d.ai_data->'models_covered' as models, d.ai_data->>'expiry_date' as expiry, f.file_no from documents d join import_files f on f.id = d.file_id
    where f.supplier_id = ${supplierId} and d.file_id <> ${fileId} and d.doc_type = 'CE' and d.ai_status = 'okundu' and d.deleted_at is null order by d.ai_data->>'issue_date' desc nulls last, d.uploaded_at desc limit 200`;
  const today = todayIst();
  for (const m of need) { const d = docs.find(x => coversModel(x.models, m) && !(/^\d{4}-\d{2}-\d{2}$/.test(x.expiry ?? '') && x.expiry < today)); if (d) out[m] = { id: d.id, name: d.original_name, file_no: d.file_no, expiry: d.expiry }; }
  return out;
}
