// Uygunluk beyanı kuralları: ürün türü, ürün grubu, türe göre zorunlu direktifler, standart ayıklama ve direktif dayanakları.
// Veritabanına bağlı değildir. Mevzuat dayanağı: 2006/42/AT (19.01.2027'ye kadar) ve Makine Emniyeti Yönetmeliği 2023/1230/AB (RG 16.10.2026/33402, 20.01.2027'den itibaren).
import { dirKey } from './directives';

type AnyRec = Record<string, any>;
export const NEW_MACHINE_DATE = '2027-01-20';
export const fold = (s: unknown) => String(s ?? '').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

type Kind = 'machine' | 'battery' | 'charger';
type Def = { key: string; kind: Kind; re: RegExp; en: string; parts?: string[]; noise?: boolean };
/** Sıra önemlidir: önce daha özel ürünler. parts: EN 62841 / EN 60745 serisinde bu ürüne ait özel bölümler. */
const DEFS: Def[] = [
  { key: 'chainsaw', kind: 'machine', re: /chain ?saw|zincirli testere|agac kesme/, en: 'Chain Saw', parts: ['4-1', '2-13'], noise: true },
  { key: 'pruning', kind: 'machine', re: /prun|budama/, en: 'Pruning Shear' },
  { key: 'hedge', kind: 'machine', re: /hedge|cit (kesme|bicme|budama)/, en: 'Hedge Trimmer', parts: ['4-2', '2-15'], noise: true },
  { key: 'brushcutter', kind: 'machine', re: /brush ?cutter|(grass|string|lawn) trimmer|tirpan|misinali/, en: 'Brush Cutter', parts: ['4-4'], noise: true },
  { key: 'mower', kind: 'machine', re: /lawn ?mower|cim bicme/, en: 'Lawn Mower', parts: ['4-3'], noise: true },
  { key: 'blower', kind: 'machine', re: /leaf ?blower|\bblower\b|yaprak ufle/, en: 'Blower', noise: true },
  { key: 'hammer', kind: 'machine', re: /rotary hammer|demolition|breaker|kirici|delici/, en: 'Rotary Hammer', parts: ['2-6'] },
  { key: 'drill', kind: 'machine', re: /drill|matkap/, en: 'Drill', parts: ['2-1', '2-2'] },
  { key: 'grinder', kind: 'machine', re: /grinder|taslama/, en: 'Angle Grinder', parts: ['2-3'] },
  { key: 'polisher', kind: 'machine', re: /polish|polisaj/, en: 'Polisher', parts: ['2-3', '2-4'] },
  { key: 'wrench', kind: 'machine', re: /wrench|somun (sikma|sokme)/, en: 'Impact Wrench', parts: ['2-2'] },
  { key: 'screwdriver', kind: 'machine', re: /screw ?driver|impact driver|tornavida|vidalama/, en: 'Screwdriver', parts: ['2-2'] },
  { key: 'circular', kind: 'machine', re: /circular saw|daire testere/, en: 'Circular Saw', parts: ['2-5'] },
  { key: 'jigsaw', kind: 'machine', re: /jig ?saw|dekupaj/, en: 'Jig Saw', parts: ['2-11'] },
  { key: 'recip', kind: 'machine', re: /reciprocating|sab(re|er) saw|tilki kuyru/, en: 'Reciprocating Saw', parts: ['2-11'] },
  { key: 'sander', kind: 'machine', re: /sander|zimpara/, en: 'Sander', parts: ['2-4'] },
  { key: 'planer', kind: 'machine', re: /planer|planya/, en: 'Planer', parts: ['2-14'] },
  { key: 'router', kind: 'machine', re: /\brouter\b|freze/, en: 'Router', parts: ['2-17'] },
  { key: 'mixer', kind: 'machine', re: /\bmixer\b|karistirici/, en: 'Mixer', parts: ['2-10'] },
];
const BATTERY: Def = { key: 'battery', kind: 'battery', re: /battery|batarya|\bpil\b|\baku\b/, en: 'Rechargeable Battery Pack' };
const CHARGER: Def = { key: 'charger', kind: 'charger', re: /charger|sarj (cihazi|aleti)/, en: 'Battery Charger' };
export type ProductType = Def & { cordless: boolean; petrol: boolean };

export function productType(desc: unknown): ProductType | null {
  const t = fold(desc); if (!t) return null;
  const petrol = /petrol|gasoline|benzin|\b\d{2,3} ?cc\b/.test(t);
  const cordless = !petrol && /cordless|akulu|sarjli|battery|li-?ion|\b(12|16|18|20|21|24|36|40)(\.\d)? ?v\b/.test(t);
  const machine = DEFS.find(d => d.re.test(t));
  const starts = /^((li-?ion|lithium|rechargeable|spare|yedek|\S*\d\S*) )*(battery|batarya|aku|pil)\b/.test(t);
  if (CHARGER.re.test(t) && !machine) return { ...CHARGER, cordless: false, petrol: false };
  if (BATTERY.re.test(t) && (!machine || (starts && /(battery|batarya|aku|pil)( pack)? (for|icin)\b/.test(t)))) return { ...BATTERY, cordless: false, petrol: false };
  return machine ? { ...machine, cordless, petrol } : null;
}
/** Aynı beyanda toplanacak kalemler: aynı tür ürün (Cordless Drill 7116, 7113, 7118 → tek beyan). */
export function groupKey(desc: unknown, model: string) {
  const p = productType(desc); if (p) return `${p.key}|${p.cordless}|${p.petrol}`;
  const w = fold(desc).replace(fold(model), ' ').replace(/[^a-z0-9]+/g, ' ').split(' ').filter(x => x && !/\d/.test(x));
  return w.some(x => x.length >= 4) ? 'ad|' + w.join(' ') : 'model|' + fold(model);
}
const title = (s: string) => s.replace(/[^\s/-]+/g, w => /\d/.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1));
/** Beyanda yazacak İngilizce ürün adı. Toplu beyandaki "A; B; C" listesinden yalnızca bu ürüne ait olan alınır. */
export function productName(descs: string[], type: ProductType | null, docNames: string[], models: string[]) {
  const clean = descs.map(d => { let t = fold(d); for (const m of models) t = t.split(fold(m)).join(' '); return t.replace(/\s+/g, ' ').trim(); });
  const noSpec = [...new Set(clean.map(d => d.split(' ').filter(w => !/\d/.test(w)).join(' ')))];
  const names = docNames.flatMap(n => String(n).split(/[;,\n]+/)).map(n => fold(n)).filter(Boolean);
  if (type) {
    if (type.kind === 'battery') return type.en;
    const words = fold(type.en).split(' '), last = words[words.length - 1];
    const own = clean.length === 1 ? clean[0] : noSpec.length === 1 ? noSpec[0] : '';
    if (own && own.includes(last) && /^[\x20-\x7e]+$/.test(own)) return title(own);
    const hit = names.find(n => productType(n)?.key === type.key);
    if (hit) return title(hit);
    return (type.cordless ? 'Cordless ' : type.petrol ? 'Petrol ' : '') + type.en;
  }
  const uniq = [...new Set(names)], tok = new Set(clean.join(' ').split(' '));
  const best = uniq.map(n => ({ n, s: n.split(' ').filter(w => tok.has(w)).length })).sort((a, b) => b.s - a.s)[0];
  return best && (best.s > 0 || uniq.length === 1) ? title(best.n) : descs[0] ?? '';
}

/** Ürün türüne göre beyanda bulunması gereken mevzuat. `arrival`: tahmini varış (piyasaya arz bundan önce olamaz). */
export function requiredDirs(type: ProductType | null, today: string, arrival: string | null, delivered: boolean): string[] {
  if (!type) return [];
  if (type.kind === 'battery') return ['(EU) 2023/1542'];
  if (type.kind === 'charger') return ['2014/35/EU', '2014/30/EU', '2011/65/EU'];
  const machine = delivered || (arrival && arrival < '2026-12-20') ? ['2006/42/EC'] : today >= NEW_MACHINE_DATE ? ['(EU) 2023/1230'] : ['2006/42/EC', '(EU) 2023/1230'];
  return [...machine, '2014/30/EU', ...(type.petrol ? ['(EU) 2016/1628'] : ['2011/65/EU']), ...(type.noise ? ['2000/14/EC'] : [])];
}
/** Bu türün kendi beyanına yazılmayacak mevzuat (ör. akülü el aletinde LVD: 75 V DC altı ve makine mevzuatı kapsamında). */
export const excludedDirs = (type: ProductType | null) => !type ? [] : type.kind === 'machine' ? ['2014/35', '2023/1542'] : type.kind === 'battery' ? ['2006/42', '2023/1230', '2014/35', '2011/65'] : ['2006/42', '2023/1230', '2023/1542'];

export const stdFam = (s: string) => s.toUpperCase().replace(/\s+/g, '').replace(/^(EN)(ISO)?(IEC)/, '$1$2').split(/[:,]/)[0];
export const cleanStd = (s: string) => s.replace(/\s+/g, ' ').replace(/\s*:\s*/g, ':').replace(/\s*\/\s*/g, '/').replace(/\s*\+\s*/g, '+').trim();
/** Standart başka bir ürüne mi ait? (Matkap beyanında taşlama bölümü gibi) */
export function foreignStd(s: string, type: ProductType | null) {
  if (!type) return false; const f = stdFam(s);
  if (type.kind !== 'machine') return /62841|60745|12100|60204/.test(f);
  const p = f.match(/(?:62841|60745)-([234]-\d+)/)?.[1];
  return !!p && !!type.parts && !type.parts.includes(p);
}
export const partial = (s: string) => /clause|annex|madde\b/i.test(s);

const FAM: Record<string, RegExp> = { '2006/42': /62841|60745|12100|60204|11680|11806/, '2023/1230': /^$/, '2014/30': /55014|55032|61000/, '2011/65': /62321|63000|50581/, '2023/1542': /62133|61960|PPP51|62281/, '2014/35': /60335|62368|60950/, '2000/14': /3744|3746|22868/, '2016/1628': /8178/ };
export type Support = 'tam' | 'kismi' | null;
/** Sertifika veya test raporu bu direktifi destekliyor mu? */
export function supports(d: AnyRec, dir: string): Support {
  const k = dirKey(dir), dirs = (d.directives ?? []).map((x: string) => dirKey(String(x))), st = (d.standards ?? []).map(String);
  const hit = st.filter((s: string) => FAM[k]?.test(stdFam(s)));
  if (hit.length && hit.every(partial)) return 'kismi';
  if (hit.length || dirs.includes(k) || (k === '2011/65' && /rohs/i.test(d.cert_kind ?? '')) || (k === '2014/30' && d.cert_kind === 'EMC') || (k === '2006/42' && d.cert_kind === 'MD')) return 'tam';
  return null;
}
export const DIR_ASK: Record<string, string> = {
  '2006/42': 'Makine güvenliği test raporu (EN 62841 serisi) isteyin.', '2014/30': 'EMC test raporu (EN IEC 55014-1 ve 55014-2) isteyin.',
  '2011/65': 'RoHS test raporu (IEC 62321) isteyin; beyana EN IEC 63000:2018 de yazılır.', '2023/1542': 'Akü için güvenlik raporu (EN 62133-2) ve 2023/1542 uygunluk belgesi isteyin.',
  '2014/35': 'Elektrik güvenliği raporu (EN 60335 serisi) isteyin.', '2000/14': 'Gürültü (ses gücü) ölçüm raporu ve garanti edilen ses gücü değerini isteyin.', '2016/1628': 'Motorun AB tip onay numarasını isteyin.',
  '2023/1230': 'Üretici, ürünü 20.01.2027’de başlayan yeni makine yönetmeliğine göre de değerlendirdiğini yazılı teyit etmeli.',
};
/** Şirket adı karşılaştırması: "YONGKANG YİSHUN TOOLS" = "Yongkang Yishun Tools CO.,LTD." */
export const companyKey = (s: unknown) => fold(s).replace(/[^a-z0-9 ]+/g, ' ').replace(/\b(co|ltd|limited|company|inc|corp|corporation|sti|as|a s)\b/g, ' ').replace(/\s+/g, ' ').trim();
