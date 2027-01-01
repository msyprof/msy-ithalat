import 'server-only';
import { cache } from 'react';
import { sql } from './db';

/** Dosya numarası → ekranda görünen numara: fatura, yoksa çeki listesi, yoksa proforma; hiçbiri okunmamışsa Özet'e yazılan proforma no. Numara yalnız gösterimdir; adresler ve kayıtlar IMP numarasını kullanır. */
export const belgeNolari = cache(async (): Promise<Map<string, string>> => {
  const r = await sql`select f.file_no, f.pi_no, (select json_object_agg(t, n) from (select distinct on (doc_type) doc_type as t, trim(ai_data->>'doc_no') as n from documents where file_id = f.id and deleted_at is null and doc_type in ('CI', 'PL', 'PI') and trim(coalesce(ai_data->>'doc_no', '')) <> '' order by doc_type, uploaded_at desc) x) as d from import_files f`;
  return new Map(r.flatMap(x => { const d = (x.d ?? {}) as Record<string, string>, n = d.CI || d.PL || d.PI || String(x.pi_no ?? '').trim(); return n ? [[x.file_no as string, n.slice(0, 40)] as [string, string]] : []; }));
});
export const belgeNo = async (no: string) => (await belgeNolari()).get(no) ?? no;
