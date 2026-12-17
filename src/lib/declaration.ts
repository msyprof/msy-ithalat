// Uygunluk Beyanı (EU Declaration of Conformity) taslağı ve belge tarihlerinin tutarlılık kontrolü.
// Hem sunucuda hem tarayıcıda kullanılabilir (veritabanına bağlı değil).
import { dirKey } from './directives';

type AnyRec = Record<string, any>;
export const normModel = (m: unknown) => String(m ?? '').toUpperCase().replace(/[\s_]/g, '').replace(/^MSY-?(?=[0-9A-Z])/, '');
const iso = (v: unknown): string | null => { const s = String(v ?? '').trim(); const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`; const t = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/); return t ? `${t[3]}-${t[2].padStart(2, '0')}-${t[1].padStart(2, '0')}` : null; };
export const trDate = (d: string | null | undefined) => d ? d.split('-').reverse().join('.') : '—';
const covers = (list: unknown, m: string) => (Array.isArray(list) ? list : []).map(normModel).some((c: string) => c === normModel(m) || (c.endsWith('*') && normModel(m).startsWith(c.slice(0, -1))));
const uniq = <T,>(a: T[], key: (x: T) => string = x => String(x)) => { const s = new Set<string>(); return a.filter(x => { const k = key(x); if (!k || s.has(k)) return false; s.add(k); return true; }); };

const DIR_NAMES: Record<string, [string, string]> = {
  '2006/42': ['Machinery Directive 2006/42/EC', 'Makine Emniyeti Yönetmeliği (2006/42/AT)'],
  '2014/30': ['Electromagnetic Compatibility Directive 2014/30/EU', 'Elektromanyetik Uyumluluk Yönetmeliği (2014/30/AB)'],
  '2014/35': ['Low Voltage Directive 2014/35/EU', 'Belirli Gerilim Sınırları İçin Tasarlanmış Elektrikli Teçhizat Yönetmeliği (2014/35/AB)'],
  '2011/65': ['RoHS Directive 2011/65/EU and (EU) 2015/863', 'Elektrikli ve Elektronik Eşyalarda Bazı Zararlı Maddelerin Kullanımının Sınırlandırılması Yönetmeliği'],
  '2000/14': ['Outdoor Noise Directive 2000/14/EC', 'Açık Alanda Kullanılan Teçhizat Gürültü Emisyonu Yönetmeliği (2000/14/AT)'],
  '2016/1628': ['Regulation (EU) 2016/1628 (non-road mobile machinery engines)', 'Yol Dışı Hareketli Makine Motorları Emisyon Tüzüğü ((AB) 2016/1628)'],
  '2023/1542': ['Batteries Regulation (EU) 2023/1542', 'Piller ve Atık Piller Tüzüğü ((AB) 2023/1542)'],
  '2014/53': ['Radio Equipment Directive 2014/53/EU', 'Telsiz Ekipmanı Yönetmeliği (2014/53/AB)'],
  '2014/32': ['Measuring Instruments Directive 2014/32/EU', 'Ölçü Aletleri Yönetmeliği (2014/32/AB)'],
  '2009/48': ['Toy Safety Directive 2009/48/EC', 'Oyuncak Güvenliği Yönetmeliği (2009/48/AT)'],
  '2016/425': ['Personal Protective Equipment Regulation (EU) 2016/425', 'Kişisel Koruyucu Donanım Yönetmeliği ((AB) 2016/425)'],
};
export const dirName = (d: string) => DIR_NAMES[dirKey(d)] ?? [d, d];

export type DateRow = { label: string; status: 'ok' | 'warn' | 'bad'; note: string };
export type DocDates = { pi: string | null; ci: string | null; pl: string | null; bl: string | null; etd: string | null; eta: string | null; certs: { name: string; issue: string | null; expiry: string | null }[] };

/** Bir model için beyan taslağının verileri: üretici, ürün, direktifler, standartlar, dayanak belgeler ve tarih aralığı. */
export function buildDraft(f: AnyRec, item: AnyRec, product: AnyRec | null, docs: AnyRec[], approvedUb: AnyRec[], prodDirs: string[], ai: { regulations?: string[]; standards?: { code: string }[] } | null = null) {
  const m = String(item.model);
  const of = (t: string) => docs.filter(d => d.doc_type === t && d.ai_data);
  const latest = (t: string) => of(t).sort((a, b) => String(b.uploaded_at).localeCompare(String(a.uploaded_at)))[0]?.ai_data ?? null;
  const ce = of('CE').filter(d => covers(d.ai_data.models_covered, m));
  const tr = of('TR').filter(d => covers(d.ai_data.models_covered, m));
  const ubHere = of('UB').filter(d => covers(d.ai_data.models_covered, m));
  const ref = approvedUb.find(a => covers(a.ai_data?.models_covered, m))?.ai_data ?? ubHere[0]?.ai_data ?? null;
  const ceD = ce.map(d => d.ai_data), trD = tr.map(d => d.ai_data);
  const manufacturer = ref?.manufacturer || ceD.find(c => c.manufacturer)?.manufacturer || ceD.find(c => c.holder)?.holder || f.supplier_name || '';
  const address = ref?.manufacturer_address || '';
  let dirs = uniq([...prodDirs, ...(ref?.directives ?? []), ...ceD.flatMap(c => c.directives ?? []), ...trD.flatMap(c => c.directives ?? [])].map(String), dirKey);
  // Standartlar: onaylı beyandaki yazılış (yıl/değişiklik dâhil) öncelikli, sonra sertifika ve test raporları
  const stdFam = (s: string) => s.toUpperCase().replace(/\s+/g, '').split(':')[0];
  let standards = uniq([...(ref?.standards ?? []), ...ceD.flatMap(c => c.standards ?? []), ...trD.flatMap(c => c.standards ?? [])].map(String), stdFam);
  // Dosyada dayanak yoksa GTİP araştırmasının (yapay zekâ) önerdiği yönetmelik ve standartlar kullanılır; ekranda belirtilir
  let suggested = false;
  if (!dirs.length && ai?.regulations?.length) { dirs = ai.regulations.map(r => (r.match(/\(?(?:AB|EU|EC)\)?\s*\d{4}\/\d{1,4}|\d{4}\/\d{1,4}\/(?:AT|AB|EC|EU)/i)?.[0] ?? r)); suggested = true; }
  if (!standards.length && ai?.standards?.length) { standards = ai.standards.map(x => x.code); suggested = true; }
  const basis = [
    ...ce.map(d => ({ kind: 'Sertifika', no: d.ai_data.cert_no ?? '', issuer: d.ai_data.issuer ?? '', date: iso(d.ai_data.issue_date), expiry: iso(d.ai_data.expiry_date) })),
    ...tr.map(d => ({ kind: `Test raporu${d.ai_data.cert_kind ? ' (' + d.ai_data.cert_kind + ')' : ''}`, no: d.ai_data.report_no ?? '', issuer: d.ai_data.issuer_lab ?? '', date: iso(d.ai_data.issue_date), expiry: null as string | null })),
  ];
  const ci = latest('CI'), pl = latest('PL'), bl = latest('BL'), pi = latest('PI');
  const dates: DocDates = { pi: iso(pi?.date) ?? iso(f.pi_date), ci: iso(ci?.date), pl: iso(pl?.date), bl: iso(bl?.shipped_on_board_date) ?? iso(bl?.date), etd: iso(f.etd), eta: iso(f.eta),
    certs: basis.map(b => ({ name: `${b.kind} ${b.no}`.trim(), issue: b.date, expiry: b.expiry })) };
  return {
    model: m, description: String(product?.description ?? item.description ?? ''), brand: String(product?.brand ?? ref?.brand ?? ceD.find(c => c.brand)?.brand ?? ''),
    productName: String(ref?.product_name ?? ceD.find(c => c.product_name)?.product_name ?? item.description ?? ''),
    gtip: String(item.gtip ?? product?.gtip ?? ''), manufacturer: String(manufacturer), address: String(address),
    directives: dirs, standards, basis, suggested, refDoc: ref ? { signatory: ref.signatory ?? '', doc_no: ref.doc_no ?? '', issue: iso(ref.issue_date) } : null, dates,
  };
}
export type Draft = ReturnType<typeof buildDraft>;

/** Beyan tarihi için uygun aralık: dayanak belgelerin en geç tarihi ile gemiye yükleme (konşimento / ETD) ve fatura tarihinin en erkeni arası. */
export function dateWindow(d: DocDates) {
  const lo = d.certs.map(c => c.issue).filter(Boolean).sort().pop() ?? null;
  const hiCands = [d.bl ?? d.etd, d.ci, d.pl].filter(Boolean) as string[];
  const hi = hiCands.sort()[0] ?? null;
  const suggest = hi && (!lo || lo <= hi) ? hi : lo && !hi ? lo : null;
  return { lo, hi, suggest };
}

/** Belge tarihlerinin gümrük ve ürün güvenliği açısından tutarlılığı. */
export function checkDates(d: DocDates, docDate: string | null, today: string): DateRow[] {
  const out: DateRow[] = [];
  if (docDate && docDate > today) out.push({ label: 'Beyan tarihi', status: 'bad', note: `Beyan tarihi (${trDate(docDate)}) ileri bir tarih olamaz; imzalandığı gün yazılır.` }); const ship = d.bl ?? d.etd; const shipName = d.bl ? 'konşimento (gemiye yükleme)' : 'tahmini yükleme (ETD)';
  if (docDate) {
    const lateCert = d.certs.filter(c => c.issue && c.issue > docDate);
    out.push(lateCert.length ? { label: 'Beyan ↔ sertifika / test raporu', status: 'bad', note: `Beyan tarihi (${trDate(docDate)}) dayandığı belgeden önce olamaz: ${lateCert.map(c => `${c.name} ${trDate(c.issue)}`).join(', ')}.` }
      : { label: 'Beyan ↔ sertifika / test raporu', status: d.certs.some(c => c.issue) ? 'ok' : 'warn', note: d.certs.some(c => c.issue) ? 'Beyan, dayandığı sertifika ve raporlardan sonra tarihli.' : 'Dosyada tarihli sertifika veya test raporu yok; beyanın dayanağını ekleyin.' });
    out.push(!ship ? { label: 'Beyan ↔ gemiye yükleme', status: 'warn', note: 'Konşimento veya ETD girilmemiş; beyan tarihi yüklemeden önce olmalı.' }
      : docDate > ship ? { label: 'Beyan ↔ gemiye yükleme', status: 'bad', note: `Beyan tarihi (${trDate(docDate)}) ${shipName} tarihinden (${trDate(ship)}) sonra. Ürün gemiye binmeden önce beyan düzenlenmiş olmalı; ithalat denetiminde (TAREKS/TSE) sorun çıkar.` }
      : { label: 'Beyan ↔ gemiye yükleme', status: 'ok', note: `Beyan, ${shipName} tarihinden (${trDate(ship)}) önce veya aynı gün.` });
    if (d.ci) out.push(docDate > d.ci ? { label: 'Beyan ↔ fatura', status: 'warn', note: `Beyan tarihi faturadan (${trDate(d.ci)}) sonra. Faturalanan malın beyanı fatura tarihinde hazır olmalı; fatura tarihine veya öncesine çekin.` } : { label: 'Beyan ↔ fatura', status: 'ok', note: `Beyan fatura tarihinden (${trDate(d.ci)}) önce veya aynı gün.` });
  }
  for (const c of d.certs) if (c.expiry && ship && c.expiry < ship) out.push({ label: 'Sertifika geçerliliği', status: 'bad', note: `${c.name} ${trDate(c.expiry)} tarihinde sona ermiş; yükleme tarihinde (${trDate(ship)}) geçersiz.` });
  if (d.ci && d.pl && d.ci !== d.pl) out.push({ label: 'Fatura ↔ çeki listesi', status: 'warn', note: `Fatura (${trDate(d.ci)}) ve çeki listesi (${trDate(d.pl)}) tarihleri farklı. Aynı sevkiyat için genellikle aynı tarih ve aynı numara kullanılır.` });
  else if (d.ci && d.pl) out.push({ label: 'Fatura ↔ çeki listesi', status: 'ok', note: 'Aynı tarihli.' });
  if (d.ci && d.bl && d.ci > d.bl) out.push({ label: 'Fatura ↔ konşimento', status: 'warn', note: `Fatura (${trDate(d.ci)}) konşimentodan (${trDate(d.bl)}) sonra. Yükleme tarihinde veya öncesinde olması önerilir; müşavirle teyit edin.` });
  if (d.pi && d.ci && d.ci < d.pi) out.push({ label: 'Proforma ↔ fatura', status: 'warn', note: `Fatura (${trDate(d.ci)}) proformadan (${trDate(d.pi)}) önce tarihli görünüyor.` });
  if (d.bl && d.eta && d.eta < d.bl) out.push({ label: 'Konşimento ↔ varış', status: 'warn', note: `Tahmini varış (${trDate(d.eta)}) konşimentodan önce görünüyor; ETA'yı güncelleyin.` });
  return out;
}

/** Hatırlatma zamanı: yüklemeden önce (üretim/yükleme aşaması, ETD'ye 21 gün kala) beyan hazırlanır;
 *  konteyner limana yaklaşınca (varışa 14 gün kala, limanda, gümrükte) imzalı beyanın dosyada olup olmadığı kontrol edilir. */
export function docReminder(f: AnyRec, today: string, hasSigned: boolean): 'hazirla' | 'eksik' | null {
  if (f.is_historic || f.status >= 6 || hasSigned) return null;
  const days = (x: string | null) => x ? (Date.parse(x) - Date.parse(today)) / 864e5 : null;
  if (f.status <= 2) { const e = days(f.etd); return e != null && e <= 21 ? 'hazirla' : null; }
  const a = days(f.eta);
  return f.status >= 4 || (a != null && a <= 14) ? 'eksik' : f.status === 3 ? 'eksik' : null;
}
