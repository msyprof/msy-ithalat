import 'server-only';
import { ceCompareAll, ceCoverage } from './doccompare';
// Bir dosyanın tüm kontrollerini (belge karşılaştırma, ödeme, sertifika, etiket) tek yerde hesaplar.
import { compareFile, comparePayments, type Check } from './compare';
import { checkCertificate, checkLabel, etiketBirlestir, type CItem } from './compliance';
import { labelVsCe } from './etiket-ce';
import { todayIst } from './domain';
import { modelSlots, coversModel, extraLabels } from './models';

type AnyRec = Record<string, any>;
const HEPSI = ['2006/42', '2023/1230', '2014/30', '2014/35', '2011/65', '2000/14', '2016/1628', '2023/1542', '2014/53'];
export function latestByType(docs: AnyRec[]) {
  const m: Record<string, AnyRec> = {};
  for (const d of docs) if (d.ai_status === 'okundu' && d.ai_data && !d.deleted_at) if (!m[d.doc_type] || d.uploaded_at > m[d.doc_type].uploaded_at) m[d.doc_type] = d;
  return m;
}
export function analyze(f: AnyRec, items: AnyRec[], docs: AnyRec[], payments: AnyRec[], decisions: AnyRec[], approvedCe: AnyRec[] = [], prodDirs: Record<string, string[]> = {}) {
  const latest = latestByType(docs);
  const data = Object.fromEntries(Object.entries(latest).map(([k, v]) => [k, v.ai_data]));
  const checks: Check[] = [...compareFile({ items, container_no: f.container_no, pol: f.pol, pod: f.pod, incoterm: f.incoterm, currency: f.currency }, data), ...comparePayments(payments, data)];
  const dec = new Map(decisions.map(d => [d.check_key, d]));
  const elimde = decisions.filter(x => x.decision === 'kabul' && String(x.check_key).startsWith('belgem:')).map(x => String(x.check_key).slice(7));   // “belge bende var” denenler
  // Sertifika/etiket kontrolü yalnızca "sertifika gerekli" işaretli kalemler için (yedek parça vb. hariç)
  const models = [...new Set(items.filter(i => i.needs_cert !== false).map(i => String(i.model)))];
  const exp = { until: /^\d{4}-\d{2}-\d{2}/.test(String(f.eta ?? '')) ? String(f.eta).slice(0, 10) : null, closed: Number(f.status) >= 6 || !!f.is_historic };
  const bl = latest.BL?.ai_data, ship = [bl?.shipped_on_board_date, bl?.date].find(x => /^\d{4}-\d{2}-\d{2}$/.test(String(x ?? ''))) ?? null;
  const cert: (CItem & { docId: string; name: string })[] = [];
  for (const d of docs) if ((d.doc_type === 'CE' || d.doc_type === 'TR' || d.doc_type === 'UB') && d.ai_status === 'okundu' && d.ai_data)
    for (const c of checkCertificate(d.ai_data, models, f.supplier_name ?? '', todayIst(), d.doc_type === 'UB' ? { skipModels: true, elimde: dec.has('beyan:' + d.id) ? HEPSI : elimde, doc: 'Uygunluk Beyanı', items, ship, closed: exp.closed, skipDirs: models.some(m => (prodDirs[String(m).toUpperCase().replace(/[\s_]/g, '').replace(/^MSY-?(?=[0-9A-Z])/, '')] ?? []).length > 0) } : d.doc_type === 'CE' ? { doc: 'CE sertifikası', assigned: d.item_models ?? [], items, ...exp } : { ...exp, ship, items })) cert.push({ ...c, docId: d.id, name: d.original_name });
  const docc = ceCompareAll(docs, approvedCe, models, prodDirs, elimde);
  // Uygunluk beyanı sorunları (zorunlu direktif eksik, onaylıya göre çıkarılan direktif/standart vb.) — panel ve sayaçlar için
  const declBad = docc.flatMap(c => c.rows.filter(r => r.status === 'bad').map(r => ({ doc: 'Uygunluk Beyanı', label: r.label, note: r.note, docId: c.docId, name: c.name })));
  const cov = ceCoverage(items, docs);
  const slots = modelSlots(items, docs);
  const tests = docs.filter(d => d.doc_type === 'TR' && d.ai_status === 'okundu' && d.ai_data);
  const noTest = tests.length ? models.filter(m => !tests.some(d => coversModel(d.ai_data.models_covered, m))) : [];
  const ham: (CItem & { docId: string; name: string })[] = [];
  for (const d of docs) if (d.doc_type === 'ET' && d.ai_status === 'okundu' && d.ai_data)
    for (const c of checkLabel(d.ai_data, models, items, { kind: d.label_kind, assigned: (d.item_models ?? []).filter((m: string) => !extraLabels(d).some(l => coversModel(l.model, m))) })) ham.push({ ...c, docId: d.id, name: d.original_name });
  // Aynı fotoğraftaki diğer etiketler (akü gibi): dosyadaki bir kaleme aitse kontrol edilir. Küçük yazıda okuma yanılabilir; eksik görünen kırmızı değil sarı olur
  for (const d of docs) for (const l of extraLabels(d)) if (models.some(m => coversModel(l.model, m)))
    for (const c of checkLabel(l, models, items)) ham.push({ ...c, status: c.status === 'bad' ? 'warn' : c.status, docId: d.id, name: d.original_name });
  const label = etiketBirlestir(ham);
  const lce = labelVsCe(items, docs);
  const bad = checks.filter(c => c.status === 'bad');
  const open = bad.filter(c => !dec.has(c.key));
  const pendingAi = docs.filter(d => d.ai_status === 'bekliyor' || d.ai_status === 'okunuyor').length;
  return { checks, dec, bad, open, cert, label, certBad: cert.filter(c => c.status === 'bad'), labelBad: label.filter(c => c.status === 'bad'), pendingAi, latest, docc, cov, slots, noTest, declBad, lce };
}
