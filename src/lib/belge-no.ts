/** Dosyanın tedarikçi belgesindeki numarası: fatura, yoksa çeki listesi, o da yoksa proforma. Hiçbiri okunmamışsa null. */
export function belgeNo(docs: Record<string, any>[]): string | null {
  for (const t of ['CI', 'PL', 'PI']) {
    const d = docs.filter(x => x.doc_type === t && !x.deleted_at && String(x.ai_data?.doc_no ?? '').trim()).sort((a, b) => String(b.uploaded_at).localeCompare(String(a.uploaded_at)))[0];
    if (d) return String(d.ai_data.doc_no).trim().slice(0, 40);
  }
  return null;
}
