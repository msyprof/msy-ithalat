import { dirKey } from './directives';
// Uygunluk Beyanı (Declaration of Conformity, belge türü UB): yeni beyanı, aynı tedarikçinin en son "onaylı referans" beyanıyla karşılaştırır.
type AnyRec = Record<string, any>;
export type DRow = { label: string; status: 'ok' | 'warn' | 'bad'; note: string };

const txt = (v: unknown) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9ÇĞİÖŞÜ]+/g, ' ').trim();
const model = (m: unknown) => String(m ?? '').toUpperCase().replace(/[\s_]/g, '').replace(/^MSY-?(?=[0-9A-Z])/, '');
const list = (v: unknown): string[] => Array.isArray(v) ? v.map(x => String(x ?? '').trim()).filter(Boolean) : v ? [String(v).trim()] : [];
// "2006/42/EC", "Directive 2014/30/EU", "(EU) 2015/863" → "2006/42"
// "EN 62841-1:2015+A11:2022" → aile "EN62841-1", sürüm "2015+A11:2022"
const stdParts = (s: string) => { const u = s.toUpperCase().replace(/\s+/g, ''); const i = u.indexOf(':'); return { fam: i > 0 ? u.slice(0, i) : u, ver: i > 0 ? u.slice(i + 1) : '' }; };
const join = (a: string[]) => a.join(', ');

export function compareDoC(ref: AnyRec, cur: AnyRec, fileModels: string[]): DRow[] {
  const out: DRow[] = [];
  const same = (a: unknown, b: unknown) => txt(a) === txt(b);
  const field = (label: string, k: string, sev: 'warn' | 'bad') => {
    if (!ref[k] && !cur[k]) return;
    out.push(same(ref[k], cur[k]) ? { label, status: 'ok', note: `Aynı: ${cur[k] ?? '—'}` }
      : { label, status: sev, note: `Önceki onaylı: ${ref[k] ?? '—'} → Yeni: ${cur[k] ?? '—'}` });
  };
  field('Üretici', 'manufacturer', 'bad');
  field('Üretici adresi', 'manufacturer_address', 'warn');
  field('Ürün adı', 'product_name', 'warn');
  field('Marka', 'brand', 'warn');

  // Modeller
  const rm = new Map(list(ref.models_covered).map(m => [model(m), m])), cm = new Map(list(cur.models_covered).map(m => [model(m), m]));
  const removed = [...rm.keys()].filter(k => !cm.has(k)), added = [...cm.keys()].filter(k => !rm.has(k));
  const inFile = new Set(fileModels.map(model));
  const removedInFile = removed.filter(k => inFile.has(k));
  if (!rm.size && !cm.size) { /* model listesi yok */ }
  else if (removedInFile.length) out.push({ label: 'Model kapsamı', status: 'bad', note: `Bu dosyadaki şu model(ler) önceki onaylı beyanda vardı, yenisinde yok: ${join(removedInFile.map(k => rm.get(k)!))}.` + (added.length ? ` Yeni eklenenler: ${join(added.map(k => cm.get(k)!))}.` : '') });
  else if (removed.length || added.length) out.push({ label: 'Model kapsamı', status: 'warn', note: [removed.length && `Çıkarılan: ${join(removed.map(k => rm.get(k)!))}`, added.length && `Eklenen: ${join(added.map(k => cm.get(k)!))}`].filter(Boolean).join(' · ') + '. Bu dosyadaki modeller etkilenmiyor.' });
  else out.push({ label: 'Model kapsamı', status: 'ok', note: `Aynı ${cm.size} model.` });

  // Direktifler
  const rd = new Map(list(ref.directives).map(d => [dirKey(d), d])), cd = new Map(list(cur.directives).map(d => [dirKey(d), d]));
  const dRem = [...rd.keys()].filter(k => !cd.has(k)), dAdd = [...cd.keys()].filter(k => !rd.has(k));
  if (rd.size || cd.size) out.push(dRem.length ? { label: 'Direktifler', status: 'bad', note: `Önceki onaylı beyandaki şu direktif(ler) yenisinde yok: ${join(dRem.map(k => rd.get(k)!))}.` + (dAdd.length ? ` Eklenen: ${join(dAdd.map(k => cd.get(k)!))}.` : '') }
    : dAdd.length ? { label: 'Direktifler', status: 'warn', note: `Yeni eklenen direktif(ler): ${join(dAdd.map(k => cd.get(k)!))}.` }
    : { label: 'Direktifler', status: 'ok', note: `Aynı: ${join([...cd.values()])}` });

  // Standartlar (sürüm değişikliği dahil)
  const rs = new Map(list(ref.standards).map(s => [stdParts(s).fam, s])), cs = new Map(list(cur.standards).map(s => [stdParts(s).fam, s]));
  const sRem = [...rs.keys()].filter(k => !cs.has(k)), sAdd = [...cs.keys()].filter(k => !rs.has(k));
  const sVer = [...cs.keys()].filter(k => rs.has(k) && stdParts(rs.get(k)!).ver !== stdParts(cs.get(k)!).ver);
  if (rs.size || cs.size) {
    const notes = [sRem.length && `Çıkarılan: ${join(sRem.map(k => rs.get(k)!))}`, sVer.length && `Sürümü değişen: ${join(sVer.map(k => `${rs.get(k)} → ${cs.get(k)}`))}`, sAdd.length && `Eklenen: ${join(sAdd.map(k => cs.get(k)!))}`].filter(Boolean);
    out.push(sRem.length ? { label: 'Standartlar', status: 'bad', note: notes.join(' · ') + '.' }
      : notes.length ? { label: 'Standartlar', status: 'warn', note: notes.join(' · ') + '.' }
      : { label: 'Standartlar', status: 'ok', note: `Aynı ${cs.size} standart.` });
  }

  // Tarih
  if (ref.issue_date && cur.issue_date) {
    const f = (d: string) => String(d).split('-').reverse().join('.');
    out.push(cur.issue_date < ref.issue_date ? { label: 'Düzenleme tarihi', status: 'warn', note: `Yeni beyan, onaylı olandan daha eski tarihli (${f(ref.issue_date)} → ${f(cur.issue_date)}).` }
      : cur.issue_date === ref.issue_date ? { label: 'Düzenleme tarihi', status: 'ok', note: `Aynı tarih: ${f(cur.issue_date)}` }
      : { label: 'Düzenleme tarihi', status: 'ok', note: `Daha yeni tarihli: ${f(ref.issue_date)} → ${f(cur.issue_date)}` });
  }
  field('İmzalayan', 'signatory', 'warn');
  field('Beyan numarası', 'doc_no', 'warn');
  const rr = list(ref.report_refs).map(txt).sort().join('|'), cr = list(cur.report_refs).map(txt).sort().join('|');
  if (rr || cr) out.push(rr === cr ? { label: 'Atıf yapılan test raporları', status: 'ok', note: `Aynı: ${join(list(cur.report_refs)) || '—'}` }
    : { label: 'Atıf yapılan test raporları', status: 'warn', note: `Önceki onaylı: ${join(list(ref.report_refs)) || '—'} → Yeni: ${join(list(cur.report_refs)) || '—'}` });
  return out;
}

export type DocCompare = { docId: string; name: string; approved: boolean; ref: { id: string; name: string; file_no: string; approved_at: string } | null; rows: DRow[] };

const modelsOf = (d: AnyRec) => list(d?.models_covered).map(model);
const covers = (covered: string[], m: string) => covered.some(c => c === m || (c.endsWith('*') && m.startsWith(c.slice(0, -1))));

/** Bir uygunluk beyanı için en uygun onaylı referans: kendisi dışında, en çok ortak modeli olan (eşitlikte en yeni) onaylı beyan. */
function refFor(ce: AnyRec, approved: AnyRec[]) {
  const mine = new Set(modelsOf(ce.ai_data));
  // Yalnızca ortak modeli olan onaylı beyanlarla karşılaştırılır (farklı ürünün beyanıyla karşılaştırmak yanıltır).
  let best: AnyRec | null = null, score = 0;
  for (const a of approved) {
    if (a.id === ce.id) continue;
    const sc = modelsOf(a.ai_data).filter(m => mine.has(m)).length;
    if (sc > score) { best = a; score = sc; }
  }
  return best;
}

/** Ürün kartında tanımlı zorunlu direktiflerin beyanda olup olmadığı (onaylı referanstan bağımsız). */
function requiredRow(ce: AnyRec, fileModels: string[], prodDirs: Record<string, string[]>): DRow | null {
  const mine = new Set(modelsOf(ce.ai_data)); const inFile = fileModels.map(model).filter(m => mine.has(m));
  const need = new Map<string, { d: string; models: string[] }>();
  for (const m of inFile) for (const d of prodDirs[m] ?? []) { const k = dirKey(d); const e = need.get(k) ?? { d, models: [] }; e.models.push(m); need.set(k, e); }
  if (!need.size) return null;
  const have = new Set(list(ce.ai_data?.directives).map(dirKey));
  const miss = [...need.entries()].filter(([k]) => !have.has(k));
  return miss.length ? { label: 'Zorunlu direktifler', status: 'bad', note: `Ürün kartında zorunlu olarak tanımlı ama beyanda olmayan: ${miss.map(([, v]) => `${v.d} (${v.models.join(', ')})`).join('; ')}.` }
    : { label: 'Zorunlu direktifler', status: 'ok', note: `Ürün kartındaki ${need.size} zorunlu direktifin hepsi beyanda var.` };
}

/** Dosyadaki her okunmuş uygunluk beyanını, tedarikçinin onaylı beyanlarından en uygun olanıyla karşılaştırır. */
export function ceCompareAll(docs: AnyRec[], approved: AnyRec[], fileModels: string[], prodDirs: Record<string, string[]> = {}): DocCompare[] {
  return docs.filter(d => d.doc_type === 'UB' && d.ai_status === 'okundu' && d.ai_data && !d.deleted_at)
    .sort((a, b) => String(b.uploaded_at).localeCompare(String(a.uploaded_at)))
    .map(ce => {
      const ref = refFor(ce, approved);
      return { docId: ce.id, name: ce.original_name, approved: !!ce.approved_at || approved.some(a => a.id === ce.id),
        ref: ref ? { id: ref.id, name: ref.original_name, file_no: ref.file_no, approved_at: ref.approved_at } : null,
        rows: [requiredRow(ce, fileModels, prodDirs), ...(ref ? compareDoC(ref.ai_data ?? {}, ce.ai_data, fileModels) : [])].filter((r): r is DRow => !!r) };
    });
}
/** Ürün kartlarından gelen { model: direktifler } eşlemesini karşılaştırma anahtarlarına çevirir. */
export const prodDirMap = (rows: { model: string; required_directives: string[] }[]) => Object.fromEntries(rows.map(r => [model(r.model), r.required_directives ?? []]));
/** Tek belge sayfası için (geriye dönük ad). */
export const ceAgainstApproved = (docs: AnyRec[], approved: AnyRec[], fileModels: string[], prodDirs: Record<string, string[]> = {}): DocCompare | null => ceCompareAll(docs, approved, fileModels, prodDirs)[0] ?? null;

export type CeCoverage = { model: string; doc: { id: string; name: string } | null; pending: boolean };
/** Sertifika gerektiren her model için: bu dosyada o modeli kapsayan bir uygunluk beyanı var mı? */
export function ceCoverage(items: AnyRec[], docs: AnyRec[]): CeCoverage[] {
  const ce = docs.filter(d => d.doc_type === 'UB' && !d.deleted_at);
  const read = ce.filter(d => d.ai_status === 'okundu' && d.ai_data);
  const pending = ce.some(d => d.ai_status === 'bekliyor' || d.ai_status === 'okunuyor');
  const seen = new Set<string>(); const out: CeCoverage[] = [];
  for (const i of items) {
    if (i.needs_cert === false) continue;
    const m = model(i.model); if (!m || seen.has(m)) continue; seen.add(m);
    const d = read.find(x => covers(modelsOf(x.ai_data), m));
    out.push({ model: String(i.model), doc: d ? { id: d.id, name: d.original_name } : null, pending: !d && pending });
  }
  return out;
}
/** CE "yüklendi" sayılması için: kalemler girilmişse her sertifikalı model bir beyanla kapsanmalı (okunması süren beyan varken eksik sayılmaz). */
export const ceComplete = (items: AnyRec[], docs: AnyRec[]) => { const c = ceCoverage(items, docs); return c.every(x => x.doc || x.pending); };
