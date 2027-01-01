// İş kuralları: durumlar, belge türleri, zorunlu belgeler, ödeme planı, maliyet hesabı.
// Bu dosya hem sunucuda hem tarayıcıda kullanılabilir (gizli bilgi içermez).

export const STATUS = ['Sipariş', 'Üretim', 'Yükleme', 'Yolda', 'Limanda', 'Gümrükte', 'Teslim edildi'] as const;
export const CUSTOMS = ['Başlamadı', 'Varış ihbarı', 'Belgeler müşavirde', 'Beyanname tescil', 'Hat / muayene', 'Vergi ödendi', 'Çekme izni'] as const;
export const CONTAINER_TYPES = ['1×20GP', '1×40GP', '1×40HC', '2×20GP', '2×40HC', '3×40HC', '4×40HC', 'LCL (parsiyel)'];
export const INCOTERMS = ['FOB', 'EXW', 'CFR', 'CIF', 'DAP'];

export type DocType = { code: string; label: string; stage: number; why: string; required: boolean; ai: boolean };
export const DOC_TYPES: DocType[] = [
  { code: 'PI', label: 'Proforma Invoice', stage: 0, why: 'Sipariş onayı ve ödeme planı için', required: true, ai: true },
  { code: 'KD', label: 'Kapora dekontu', stage: 1, why: 'Üretime geçmeden önce', required: true, ai: true },
  { code: 'CI', label: 'Commercial Invoice', stage: 2, why: 'Gümrük ve belge karşılaştırması için', required: true, ai: true },
  { code: 'PL', label: 'Packing List', stage: 2, why: 'Ağırlık, koli ve konteyner kontrolü', required: true, ai: true },
  { code: 'CE', label: 'CE sertifikası', stage: 2, why: 'Belgelendirme kuruluşunun belgesi; uygunluk beyanının (declaration) dayanağıdır, onun yerine geçmez. Her kalem için ayrı istenir; bir belge birden çok kalemi kapsıyorsa hepsine sayılır.', required: true, ai: true },
  { code: 'UB', label: 'Uygunluk Beyanı (Declaration of Conformity)', stage: 2, why: 'Üreticinin imzaladığı belge. Tarihi fatura ve yüklemeden (konşimento) sonra olamaz. Bir declaration aynı tür ürünün birden çok modelini kapsayabilir.', required: true, ai: true },
  { code: 'TR', label: 'Test raporu (EMC / MD / LVD / RoHS)', stage: 2, why: 'Rapor tarihi yüklemeden (konşimento) sonra olamaz', required: true, ai: true },
  { code: 'ET', label: 'Ürün ve koli etiketi fotoğrafı', stage: 2, why: 'Yüklemeden önce etiket kontrolü. Her kalemin ürün etiketi ve koli etiketi ayrı istenir.', required: true, ai: true },
  { code: 'BD', label: 'Bakiye dekontu', stage: 3, why: 'Bakiyeyi ödediğinizde yükleyin', required: false, ai: true },
  { code: 'BL', label: 'Bill of Lading', stage: 3, why: 'Malın gemiye yüklendiğini gösterir', required: true, ai: true },
  { code: 'SG', label: 'Sigorta poliçesi', stage: 3, why: 'Sigorta yaptırdıysanız yükleyin; bedeli gümrük kıymetine eklenir.', required: false, ai: false },
  { code: 'VI', label: 'Varış ihbarı', stage: 4, why: 'Liman ve ardiye takibi', required: true, ai: false },
  { code: 'MS', label: 'Menşe şahadetnamesi', stage: 4, why: 'Çin menşeli mal İGV’si ödenerek girdiğinde genelde aranmaz; damping gibi menşe bazlı önlem varsa veya müşavir isterse yükleyin.', required: false, ai: false },
  { code: 'GB', label: 'Gümrük beyannamesi', stage: 6, why: 'Müşavirden alınır', required: true, ai: false },
  { code: 'VD', label: 'Vergi dekontu', stage: 6, why: 'Maliyet hesabı için', required: true, ai: false },
  { code: 'EK', label: 'Ek belge', stage: 99, why: 'Yazışma, fotoğraf, numune raporu vb.', required: false, ai: false },
];
export const docType = (c: string) => DOC_TYPES.find(d => d.code === c);
export const requiredFor = (stage: number) => DOC_TYPES.filter(d => d.required && d.stage <= stage);
export const missingFor = (stage: number, have: Set<string>) => requiredFor(stage).filter(d => !have.has(d.code));

export const num = (v: unknown) => (v == null || v === '' ? 0 : Number(v));
export const itemsTotal = (items: { qty: number | string; unit_price: number | string }[]) =>
  Math.round(items.reduce((s, i) => s + num(i.qty) * num(i.unit_price), 0) * 100) / 100;

/** %30 kapora + %70 bakiye planı. Kapora vadesi proforma + 5 gün, bakiye vadesi yükleme - 7 gün. */
export function paymentPlan(total: number, depositPct: number, piDate: string | null, etd: string | null) {
  const add = (d: string | null, n: number) => { if (!d) return null; const [y, m, dd] = d.split('-').map(Number); const x = new Date(Date.UTC(y, m - 1, dd + n)); return x.toISOString().slice(0, 10); };
  const dep = Math.round(total * depositPct) / 100;
  return [
    { kind: 'kapora' as const, amount: dep, due: add(piDate, 5) },
    { kind: 'bakiye' as const, amount: Math.round((total - dep) * 100) / 100, due: add(etd, -7) },
  ];
}

/** Masraf türleri. include: geliş maliyetine katılır mı (ithalat KDV'si genelde indirilebildiği için katılmaz). */
export const COST_CATS = [
  { k: 'navlun', label: 'Navlun (gemi)', cur: 'USD', include: true },
  { k: 'sigorta', label: 'Sigorta', cur: 'USD', include: true },
  { k: 'banka', label: 'Banka / transfer masrafı', cur: 'USD', include: true },
  { k: 'vergi', label: 'Gümrük vergisi (GV, İGV)', cur: 'TRY', include: true },
  { k: 'kkdf', label: 'KKDF (vadeli ödemede %6)', cur: 'TRY', include: true },
  { k: 'kdv', label: 'İthalat KDV', cur: 'TRY', include: false },
  { k: 'tse', label: 'TSE / ürün güvenliği denetimi', cur: 'TRY', include: true },
  { k: 'musavir', label: 'Gümrük müşaviri ücreti', cur: 'TRY', include: true },
  { k: 'antrepo', label: 'Antrepo / ardiye', cur: 'TRY', include: true },
  { k: 'liman', label: 'Liman, yükleme-boşaltma, THC', cur: 'TRY', include: true },
  { k: 'nakliye', label: 'Yurt içi nakliye', cur: 'TRY', include: true },
  { k: 'diger', label: 'Diğer', cur: 'TRY', include: true },
] as const;
export const costCat = (k: string) => COST_CATS.find(c => c.k === k) ?? COST_CATS[COST_CATS.length - 1];
export type CostLine = { cat: string; desc: string; amount: number; cur: 'USD' | 'TRY'; include: boolean };
export type CostInput = { fx_rate: number; alloc_method: 'deger' | 'agirlik' | 'adet'; lines: CostLine[] };
export type CostItem = { model: string; qty: number; unit_price: number; unit_weight_kg: number };
/** Veritabanı satırından (import_costs) maliyet girdisi. */
export function costInput(c: Record<string, unknown> | null | undefined): CostInput {
  const raw = Array.isArray(c?.lines) ? (c!.lines as Record<string, unknown>[]) : [];
  return { fx_rate: num(c?.fx_rate), alloc_method: ((c?.alloc_method as string) ?? 'deger') as CostInput['alloc_method'],
    lines: raw.map(l => ({ cat: String(l.cat ?? 'diger'), desc: String(l.desc ?? ''), amount: num(l.amount), cur: l.cur === 'USD' ? 'USD' : 'TRY', include: l.include !== false })) };
}
export function landedCost(items: CostItem[], c: CostInput) {
  const fob = items.reduce((s, i) => s + i.qty * i.unit_price, 0);
  const inc = c.lines.filter(l => l.include && l.amount > 0);
  const usdExtra = inc.filter(l => l.cur === 'USD').reduce((s, l) => s + l.amount, 0);
  const tryExtra = inc.filter(l => l.cur === 'TRY').reduce((s, l) => s + l.amount, 0);
  const excludedTry = c.lines.filter(l => !l.include && l.cur === 'TRY').reduce((s, l) => s + l.amount, 0);
  const excludedUsd = c.lines.filter(l => !l.include && l.cur === 'USD').reduce((s, l) => s + l.amount, 0);
  const extra = usdExtra + (c.fx_rate > 0 ? tryExtra / c.fx_rate : 0);
  const base = items.map(i => c.alloc_method === 'deger' ? i.qty * i.unit_price : c.alloc_method === 'agirlik' ? i.qty * (i.unit_weight_kg || 0) : i.qty);
  const bs = base.reduce((a, b) => a + b, 0);
  const rows = items.map((i, k) => {
    const share = bs > 0 ? (extra * base[k] / bs) / i.qty : 0;
    const unit = i.unit_price + share;
    return { ...i, share, unit, unitTry: unit * c.fx_rate, lineTotal: unit * i.qty };
  });
  const noWeightModels = c.alloc_method === 'agirlik' ? items.filter(i => !(i.unit_weight_kg > 0)).map(i => i.model) : [];
  const noWeight = noWeightModels.length > 0;
  return { fob, usdExtra, tryExtra, excludedTry, excludedUsd, extra, total: fob + extra, pct: fob ? extra / fob * 100 : 0, rows, missingFx: tryExtra > 0 && !(c.fx_rate > 0), noWeight, noWeightModels };
}

/** ISO 6346 konteyner numarası kontrol hanesi doğrulaması (ör. MSKU1234565). */
/** Bir alanda birden çok konteyner yazılabilir: "TRDU9490120, TRDU9489181". */
export const konteynerler = (x: unknown): string[] => [...new Set([...String(x ?? '').toUpperCase().matchAll(/[A-Z]{4}[\s-]?\d{6}[\s-]?\d(?!\d)/g)].map(m => m[0].replace(/[\s-]/g, '')))];
export function containerValid(no: string): boolean | null {
  const s = (no || '').toUpperCase().replace(/[\s-]/g, '');
  if (!/^[A-Z]{4}\d{7}$/.test(s)) return null;
  const val = (ch: string) => { if (/\d/.test(ch)) return Number(ch); let v = ch.charCodeAt(0) - 55; v += Math.floor((v - 1) / 10); return v; };
  let sum = 0; for (let i = 0; i < 10; i++) sum += val(s[i]) * 2 ** i;
  return (sum % 11) % 10 === Number(s[10]);
}

export const fmtUsd = (n: number | string, d = 0) => '$' + Number(n || 0).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
export const fmtTry = (n: number | string) => '₺' + Number(n || 0).toLocaleString('tr-TR', { maximumFractionDigits: 0 });
export const fmtNum = (n: number | string, d = 0) => Number(n || 0).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
export const fmtDate = (s: string | null | undefined) => s ? s.slice(0, 10).split('-').reverse().join('.') : '—';
export function todayIst() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date()); }
export function daysUntil(s: string | null) { if (!s) return null; const t = todayIst(); return Math.round((Date.parse(s) - Date.parse(t)) / 864e5); }
