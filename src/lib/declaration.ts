// Uygunluk Beyanı (EU Declaration of Conformity) taslağı ve belge tarihlerinin tutarlılık kontrolü.
// Hem sunucuda hem tarayıcıda kullanılabilir (veritabanına bağlı değil).
import { dirKey } from './directives';
import { cleanStd, companyKey, DIR_ASK, excludedDirs, foreignStd, partial, productName, hasReg, isFuture, konuOf, productType, regOf, requiredDirs, stdFam, supports } from './doc-rules';

type AnyRec = Record<string, any>;
import { coversModel } from './models';
export const normModel = (m: unknown) => String(m ?? '').toUpperCase().replace(/[\s_]/g, '').replace(/^MSY-?(?=[0-9A-Z])/, '');
const iso = (v: unknown): string | null => { const s = String(v ?? '').trim(); const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`; const t = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/); return t ? `${t[3]}-${t[2].padStart(2, '0')}-${t[1].padStart(2, '0')}` : null; };
export const trDate = (d: string | null | undefined) => d ? d.split('-').reverse().join('.') : '—';
const covers = coversModel;
const uniq = <T,>(a: T[], key: (x: T) => string = x => String(x)) => { const s = new Set<string>(); return a.filter(x => { const k = key(x); if (!k || s.has(k)) return false; s.add(k); return true; }); };

const DIR_NAMES: Record<string, [string, string]> = {
  '2006/42': ['Machinery Directive 2006/42/EC', 'Makine Emniyeti Yönetmeliği (2006/42/AT)'],
  '2023/1230': ['Machinery Regulation (EU) 2023/1230', 'Makine Emniyeti Yönetmeliği (2023/1230/AB)'],
  '2014/30': ['Electromagnetic Compatibility Directive 2014/30/EU', 'Elektromanyetik Uyumluluk Yönetmeliği (2014/30/AB)'],
  '2014/35': ['Low Voltage Directive 2014/35/EU', 'Belirli Gerilim Sınırları İçin Tasarlanmış Elektrikli Teçhizat Yönetmeliği (2014/35/AB)'],
  '2011/65': ['RoHS Directive 2011/65/EU and (EU) 2015/863', 'Elektrikli ve Elektronik Eşyalarda Zararlı Madde Kısıtlaması – RoHS (2011/65/AB)'],
  '2000/14': ['Outdoor Noise Directive 2000/14/EC', 'Açık Alanda Kullanılan Teçhizat Gürültü Emisyonu Yönetmeliği (2000/14/AT)'],
  '2016/1628': ['Regulation (EU) 2016/1628 (non-road mobile machinery engines)', 'Yol Dışı Hareketli Makine Motorları Emisyon Tüzüğü ((AB) 2016/1628)'],
  '2023/1542': ['Batteries Regulation (EU) 2023/1542', 'Piller ve Atık Piller Tüzüğü ((AB) 2023/1542)'],
  '2014/53': ['Radio Equipment Directive 2014/53/EU', 'Telsiz Ekipmanı Yönetmeliği (2014/53/AB)'],
  '2014/32': ['Measuring Instruments Directive 2014/32/EU', 'Ölçü Aletleri Yönetmeliği (2014/32/AB)'],
  '2009/48': ['Toy Safety Directive 2009/48/EC', 'Oyuncak Güvenliği Yönetmeliği (2009/48/AT)'],
  '2016/425': ['Personal Protective Equipment Regulation (EU) 2016/425', 'Kişisel Koruyucu Donanım Yönetmeliği ((AB) 2016/425)'],
};
/** Alt düzenleme ve değişiklikler beyana ayrı yazılmaz; ana mevzuatın parçasıdır. */
const ANA: Record<string, string> = { ...Object.fromEntries(['2017/654', '2017/655', '2017/656', '2018/987', '2018/988', '2018/989', '2020/1040', '2021/1068', '2021/1398', '2022/992'].map(k => [k, '(EU) 2016/1628'])), '2005/88': '2000/14/EC', '2024/1208': '2000/14/EC', '2015/863': '2011/65/EU', '2017/2102': '2011/65/EU' };
export const anaMevzuat = (d: string) => ANA[dirKey(d)] ?? d;
export const dirName = (d: string): [string, string] => DIR_NAMES[dirKey(d)] ?? [/regulation|directive/i.test(d) ? d : `Regulation ${d}`, regOf(d)?.name || d];

export type DateRow = { label: string; status: 'ok' | 'warn' | 'bad'; note: string };
export type DocDates = { pi: string | null; ci: string | null; pl: string | null; bl: string | null; etd: string | null; eta: string | null; certs: { name: string; issue: string | null; expiry: string | null }[] };

/** Direktiflerin beyanda yazılacak hâli. */
export const dirLines = (dirs: string[]) => dirs.map(d => dirName(d)[0]);
export type Evidence = { dir: string; name: string; status: 'ok' | 'kismi' | 'yok' | 'teyit' | 'bilgi' | 'beyan'; docs: string[]; missing: string[]; ask: string };
export type SignedCheck = { id: string; name: string; models: string[]; issue: string | null; notes: string[]; infos: string[]; ciddi: boolean; yedek: boolean; kabul: boolean };

/** Bir ürün grubu (aynı tür ürünün bütün modelleri) için beyan taslağının verileri. */
export function buildDraft(f: AnyRec, group: AnyRec[], products: AnyRec[], docs: AnyRec[], approvedUb: AnyRec[], prodDirs: string[], ai: { regulations?: string[]; standards?: { code: string }[] } | null, today: string, bilinen: AnyRec[] = [], kararlar: string[] = [], digerModeller: string[] = []) {
  const elimde = (k: string) => kararlar.includes('belgem:' + dirKey(k));   // kullanıcı “bu belge bende var” demiş
  const models = group.map(i => String(i.model)), descs = [...new Set(group.map(i => String(i.description ?? '').trim()).filter(Boolean))];
  const any = (d: AnyRec) => models.some(m => covers(d.ai_data?.models_covered, m) || (d.item_models ?? []).some((x: string) => covers([x], m)));
  const of = (t: string) => docs.filter(d => d.doc_type === t && d.ai_data);
  const latest = (t: string) => of(t).sort((a, b) => String(b.uploaded_at).localeCompare(String(a.uploaded_at)))[0]?.ai_data ?? null;
  const type = productType(descs[0], group[0]?.gtip) ?? productType(products[0]?.description, products[0]?.gtip);
  const ceT = of('CE').filter(any), trT = of('TR').filter(any), ubHere = of('UB').filter(any);
  // Yanlış satıra yüklenmiş rapor (ör. somun sıkmanın raporu matkaba): üzerinde yalnızca başka kalemin modeli yazıyorsa ve aynı konunun bu ürüne ait raporu varsa beyana dayanak yazılmaz
  const okur = (d: AnyRec) => models.some(m => covers(d.ai_data?.models_covered, m)), KONU = ['2006/42', '2014/30', '2011/65', '2000/14'];
  const buna = (d: AnyRec) => okur(d) || !digerModeller.some(m => covers(d.ai_data?.models_covered, m)) || !KONU.some(k => supports(d.ai_data, k) && [...ceT, ...trT].some(o => okur(o) && supports(o.ai_data, k)));
  const ce = ceT.filter(buna), tr = trT.filter(buna);
  // En çok bu ürüne özel beyan önce: toplu beyan (çok ürünlü) en sona
  const names = (d: AnyRec) => String(d.ai_data?.product_name ?? '').split(/[;,\n]+/).filter(x => x.trim()).length;
  const refs = [...approvedUb.filter(any), ...ubHere].sort((a, b) => names(a) - names(b) || (a.ai_data?.models_covered?.length ?? 0) - (b.ai_data?.models_covered?.length ?? 0));
  const ref = refs[0]?.ai_data ?? null;
  // “Same as holder / applicant” firma adı değildir: belge sahibinin adı ve adresi kullanılır
  const ayni = (x: unknown) => /^\s*(the\s+)?same\s+(as|with)\b/i.test(String(x ?? ''));
  const firma = (c: AnyRec): AnyRec => ayni(c.manufacturer) || ayni(c.manufacturer_address) ? { ...c, manufacturer: ayni(c.manufacturer) ? c.holder ?? c.applicant ?? null : c.manufacturer, manufacturer_address: ayni(c.manufacturer_address) ? null : c.manufacturer_address } : c;
  const ceD = ce.map(d => firma(d.ai_data)), trD = tr.map(d => firma(d.ai_data)), onay = (c: AnyRec) => (c.directives ?? []).some((x: string) => dirKey(String(x)) === '2016/1628');

  // Üretici: belgedeki ad; aynı firmanın dosyadaki başka beyanı varsa tam unvan, adres ve imza yetkilisi oradan
  // Dosyada yoksa aynı fabrikanın önceki belgeleri, kaydettiğiniz taslaklar, sertifika ve faturadaki adres kullanılır (yalnızca unvan aynıysa)
  const allUb = [...[...approvedUb, ...of('UB')].map(d => d.ai_data).filter(Boolean), ...bilinen].filter(u => !ayni(u.manufacturer));
  const sameCo = (a: unknown, b: unknown) => { const x = companyKey(a), y = companyKey(b); return !!x && x === y; };
  const sib0 = allUb.find(u => sameCo(u.manufacturer, f.supplier_name));
  const makerName = ref?.manufacturer || ceD.find(c => c.manufacturer)?.manufacturer || ceD.find(c => c.holder)?.holder || sib0?.manufacturer || trD.find(c => c.manufacturer)?.manufacturer || f.supplier_name || '';
  const sib = allUb.filter(u => sameCo(u.manufacturer, makerName));
  const manufacturer = sib.map(u => String(u.manufacturer)).sort((a, b) => b.length - a.length)[0] ?? makerName;
  const address = ref?.manufacturer_address || sib.find(u => u.manufacturer_address)?.manufacturer_address || '';
  const yeniAdr = [...ceD, ...trD].filter(c => c.manufacturer_address && sameCo(c.manufacturer ?? c.holder, makerName) && !onay(c)).sort((a, b) => String(b.issue_date ?? '').localeCompare(String(a.issue_date ?? '')))[0]?.manufacturer_address;
  const adr = (type?.petrol ? yeniAdr : '') || address || ceD.concat(trD).find(c => c.manufacturer_address && sameCo(c.manufacturer, makerName))?.manufacturer_address || '';
  // Rapor ve sertifikadaki güncel adres etiketteki adresle aynıdır; eski declaration’da kısaltılmış olabilir. Motor tip onayı başka (eski) adres gösterebilir, kullanılmaz
  const sehir = String(address || adr), city = sehir.match(/([A-Z][a-z]+)\s+City\b/i)?.[1] ?? sehir.match(/,\s*([A-Z]{3,})\s*,\s*[A-Z]+(?:\s+Province)?\s*,?\s*(?:P\.?\s*R\.?\s*)?China/i)?.[1], cn = /china|p\.?\s*r\.?\s*c/i.test(String(adr));
  const place = ref?.place_of_issue || sib.find(u => u.place_of_issue)?.place_of_issue || (city ? city[0].toUpperCase() + city.slice(1).toLowerCase() + (cn ? ', China' : '') : '');
  const techFile = ref?.tech_file_person || sib.find(u => u.tech_file_person)?.tech_file_person || '';
  const sg0 = String(ref?.signatory || sib.find(u => u.signatory)?.signatory || ''), sign = sib.map(u => String(u.signatory ?? '')).filter(x => sg0 && companyKey(x).startsWith(companyKey(sg0))).sort((a, b) => b.length - a.length)[0] ?? sg0, sm = sign.replace(/[()]+/g, ', ').replace(/[\s,]+$/, '').match(/^(.*?)\s*(?:,|–|\s-\s)\s*(.+)$/);

  // Mevzuat: ürün türünün zorunluları + ürün kartında seçilenler ve belgelerdekiler; bu ürüne ait olmayanlar çıkarılır
  const delivered = !!f.is_historic || Number(f.status) >= 6;
  const need = requiredDirs(type, today, iso(f.eta), delivered), ex = excludedDirs(type);
  const fromDocs = [...prodDirs, ...refs.flatMap(r => r.ai_data?.directives ?? []), ...ceD.flatMap(c => c.directives ?? []), ...trD.flatMap(c => c.directives ?? [])].map(x => anaMevzuat(String(x))).filter(d => { const k = konuOf(d); return !k || need.some(n => dirKey(n) === dirKey(d)) || !need.some(n => konuOf(n) === k); });
  let dirs = uniq([...need, ...fromDocs], dirKey).filter(d => !ex.includes(dirKey(d)));
  const droppedDirs = uniq(fromDocs, dirKey).filter(d => ex.includes(dirKey(d)));
  // Standartlar önce bu ürüne özel belgelerden; toplu beyandan yalnızca özel belgelerde hiç karşılığı olmayan konular (ör. makine güvenliği) tamamlanır
  const stdOf = (l: AnyRec[]) => l.flatMap(x => x.standards ?? []).map((x: unknown) => cleanStd(String(x)));
  const ownStd = stdOf([...refs.filter(r => names(r) <= 1).map(r => r.ai_data), ...ceD, ...trD]).filter(x => !foreignStd(x, type));
  const topic = (x: string) => ['2006/42', '2014/30', '2011/65', '2023/1542'].find(k => supports({ standards: [x] }, k)) ?? stdFam(x), done = new Set(ownStd.map(topic));
  const srcStd = uniq([...ownStd, ...stdOf([...ceD, ...trD]), ...stdOf(refs.map(r => r.ai_data)).filter(x => foreignStd(x, type) || !done.has(topic(x)))].sort((a, b) => Number(partial(a)) - Number(partial(b))), stdFam);
  const mains = (x: string) => !!type?.cordless && /61000-3-/.test(stdFam(x));   // şebeke akımı standardı akülü alete yazılmaz
  const degil = (x: string) => /^(EK\s?\d|AfPS)/i.test(x) || /^(EN)?(IEC)?61000-4-|62321/.test(stdFam(x).replace('ENIEC', 'EN')) || (partial(x) && srcStd.some(y => !partial(y)));   // Alman GS kararları, deney yöntemleri (EMC 61000-4, RoHS 62321) ve yalnız bir madde için yapılmış deney beyana yazılmaz
  let standards = srcStd.filter(x => !foreignStd(x, type) && !mains(x) && !degil(x)); const droppedStds = srcStd.filter(x => foreignStd(x, type) || mains(x) || /^(EK\s?\d|AfPS)/i.test(x));
  // RoHS raporu varsa beyana uyumlaştırılmış standart EN IEC 63000 yazılır
  if (dirs.some(d => dirKey(d) === '2011/65') && trD.concat(ceD).some(c => supports(c, '2011/65') === 'tam') && !standards.some(x => /63000|50581/.test(x))) standards = [...standards, 'EN IEC 63000:2018'];
  // Dosyada dayanak yoksa GTİP araştırmasının (yapay zekâ) önerdiği yönetmelik ve standartlar kullanılır; ekranda belirtilir
  let suggested = false;
  if (!dirs.length && ai?.regulations?.length) { dirs = ai.regulations.map(r => (r.match(/\(?(?:AB|EU|EC)\)?\s*\d{4}\/\d{1,4}|\d{4}\/\d{1,4}\/(?:AT|AB|EC|EU)/i)?.[0] ?? r)); suggested = true; }
  if (!standards.length && ai?.standards?.length) { standards = ai.standards.map(x => x.code).filter(x => !foreignStd(x, type)); suggested = true; }

  // Henüz yürürlüğe girmemiş mevzuat uyarı değildir: varış tarihine göre bilgi verilir
  const yeniNot = (n: string) => { const e = regOf(n)?.effective ?? '', a = iso(f.eta);
    return a && a < e ? `Şu an gerekmiyor: tahmini varış ${trDate(a)}, yeni yönetmelik ${trDate(e)} tarihinde başlıyor. Mal o tarihten önce piyasaya arz edilmezse gerekebilir.`
      : a ? `Tahmini varış ${trDate(a)}, yeni yönetmelik ${trDate(e)} tarihinde başlıyor. Bu mal için gerekip gerekmediğini müşavirinize sorun.`
      : `Yeni yönetmelik ${trDate(e)} tarihinde başlıyor; şu an gerekmiyor. Dosyaya tahmini varış tarihini girin, sistem ona göre yorumlasın.`; };
  // Her direktif için dosyada sertifika / test raporu var mı? (Beyanın kendisi kanıt sayılmaz.)
  const evidence: Evidence[] = dirs.map(d => {
    if (dirKey(d) === '2023/1230' || (regOf(d)?.effective && isFuture(d, today))) { const has = [...ce, ...tr].filter(x => (x.ai_data.directives ?? []).some((y: string) => dirKey(String(y)) === dirKey(d))); return { dir: d, name: dirName(d)[1], status: has.length ? 'ok' : elimde(d) ? 'beyan' : isFuture(d, today) ? 'bilgi' : 'teyit', docs: has.map(x => x.original_name), missing: [], ask: isFuture(d, today) ? yeniNot(d) : DIR_ASK[dirKey(d)] ?? 'Üretici, ürünü yeni yönetmeliğe göre de değerlendirdiğini yazılı teyit etmeli.' }; }
    const full = [...ceT, ...trT].filter(x => supports(x.ai_data, d) === 'tam'), part = [...ceT, ...trT].filter(x => supports(x.ai_data, d) === 'kismi');
    const cov = (l: AnyRec[], m: string) => l.some(x => covers(x.ai_data.models_covered, m) || (x.item_models ?? []).some((y: string) => covers([y], m)));
    const missing = models.filter(m => !cov(full, m));
    return { dir: d, name: dirName(d)[1], status: !missing.length ? 'ok' : elimde(d) ? 'beyan' : part.length || missing.length < models.length ? 'kismi' : 'yok', docs: [...full, ...part].map(x => x.original_name as string), missing, ask: DIR_ASK[dirKey(d)] ?? 'Dayanak belgeyi tedarikçiden isteyin.' };
  });
  const partStd = uniq(trD.flatMap(c => c.standards ?? []).map(x => cleanStd(String(x)))).filter(partial);

  // Dosyadaki imzalı beyanlar bu gruba yetiyor mu?
  const ship = iso(latest('BL')?.shipped_on_board_date) ?? iso(latest('BL')?.date) ?? iso(f.etd);
  const signedDocs: SignedCheck[] = ubHere.map(d => {
    const u = d.ai_data, have = (u.directives ?? []).map((x: string) => dirKey(String(x))), notes: string[] = [], infos: string[] = [];
    const yedek = names(d) > 1 && models.every(m => ubHere.some(o => o !== d && names(o) <= 1 && !o.deleted_at && covers(o.ai_data.models_covered, m)));   // grubun kendi declaration’ı varsa toplu belge yalnızca yedektir
    const lack = need.filter(n => !isFuture(n, today) && !hasReg(have, dirKey(n)));
    const l1 = lack.filter(x => !elimde(x)), l2 = lack.filter(elimde);
    if (l1.length) notes.push(`Yazmayan zorunlu mevzuat: ${l1.map(x => dirName(x)[1]).join(', ')}.`);
    if (l2.length) infos.push(`Belgede yazmıyor, raporu sizde: ${l2.map(x => dirName(x)[1]).join(', ')}.`);
    for (const n of need.filter(n => isFuture(n, today) && !have.includes(dirKey(n)))) infos.push(`${dirName(n)[1]}: ${yeniNot(n)}`);
    if (names(d) > 1) notes.push('Toplu beyan: farklı ürün türleri tek belgede. Her ürün grubu için ayrı beyan isteyin.');
    const extra = (u.standards ?? []).map(String).filter((x: string) => foreignStd(x, type)); if (extra.length && names(d) <= 1) notes.push(`Bu ürüne ait olmayan standart: ${extra.map(cleanStd).join(', ')}.`);
    const di = iso(u.issue_date), ciddi = !di || (!!ship && di > ship); if (!di) notes.push('Tarih okunamadı.'); else if (ship && di > ship) notes.push(`Tarihi (${trDate(di)}) gemiye yüklemeden (${trDate(ship)}) sonra.`);
    return { id: d.id, name: d.original_name, models: models.filter(m => covers(u.models_covered, m) || (d.item_models ?? []).some((x: string) => covers([x], m))), issue: di, notes: yedek ? [] : notes, infos: yedek ? ['Yedek toplu belge: bu grubun kendi declaration’ı da dosyada, esas alınan odur.'] : infos, ciddi: ciddi && !yedek, yedek, kabul: kararlar.includes('beyan:' + d.id) && !ciddi };
  });

  const basis = [
    ...ce.map(d => ({ kind: 'Sertifika', no: d.ai_data.cert_no ?? '', issuer: d.ai_data.issuer ?? '', date: iso(d.ai_data.issue_date), expiry: iso(d.ai_data.expiry_date) })),
    ...tr.map(d => d.ai_data.approval_no ? { kind: 'AB tip onayı (2016/1628)', no: d.ai_data.approval_no, issuer: d.ai_data.approval_authority ?? '', date: iso(d.ai_data.issue_date), expiry: null as string | null } : ({ kind: `Test raporu${(d.ai_data.directives ?? []).some((x: string) => dirKey(String(x)) === '2000/14') ? ' (Noise)' : d.ai_data.cert_kind && d.ai_data.cert_kind !== 'Other' ? ' (' + d.ai_data.cert_kind + ')' : ''}`, no: d.ai_data.report_no ?? '', issuer: d.ai_data.issuer_lab ?? '', date: iso(d.ai_data.issue_date), expiry: null as string | null })),
  ];
  // Gürültü: 2000/14 beyanda ölçülen ve garanti edilen ses gücünü ister. Değer bu konudaki en yeni rapordan gelir
  const ses = trD.filter(c => (c.directives ?? []).some((x: string) => dirKey(String(x)) === '2000/14') && (c.lwa_measured || c.lwa_guaranteed)).sort((a, b) => String(b.issue_date ?? '').localeCompare(String(a.issue_date ?? '')))[0] ?? null;
  const db = (x: unknown) => String(x ?? '').match(/\d+(?:[.,]\d+)?/)?.[0].replace(',', '.') ?? '........';
  const noise = type?.noise && need.some(d => dirKey(d) === '2000/14') ? `Measured sound power level LwA: ${db(ses?.lwa_measured)} dB(A); guaranteed sound power level LwA: ${db(ses?.lwa_guaranteed)} dB(A); conformity assessment procedure: ${['brushcutter', 'chainsaw', 'hedge'].includes(type.key) ? 'Annex V (internal control of production)' : '........................'}` : '';
  const ci = latest('CI'), pl = latest('PL'), bl = latest('BL'), pi = latest('PI');
  const dates: DocDates = { pi: iso(pi?.date) ?? iso(f.pi_date), ci: iso(ci?.date), pl: iso(pl?.date), bl: iso(bl?.shipped_on_board_date) ?? iso(bl?.date), etd: iso(f.etd), eta: iso(f.eta),
    certs: basis.map(b => ({ name: `${b.kind} ${b.no}`.trim(), issue: b.date, expiry: b.expiry })) };
  // Beyana yalnızca malın geleceği tarihte geçerli mevzuat yazılır; henüz yürürlükte olmayan, varış ona denk geliyorsa eklenir
  const eta = iso(f.eta), yazilan = dirs.filter(d => !isFuture(d, today) || (!!eta && eta >= (regOf(d)?.effective ?? '')));
  const name = productName(descs, type, [...refs.map(r => r.ai_data?.product_name), ...ceD.map(c => c.product_name), ...trD.map(c => c.product_name)].filter(Boolean), models);
  return {
    key: models.join('+').slice(0, 100), models, model: models.join(', '), typeKey: type?.key ?? null, kind: type?.kind ?? null,
    brand: String(products.find(p => p.brand)?.brand ?? ref?.brand ?? ceD.find(c => c.brand)?.brand ?? sib.find(u => u.brand)?.brand ?? ''),
    productName: name, manufacturer: String(manufacturer), address: String(adr), place: String(place), techFile: String(techFile),
    directives: dirs, lines: dirLines(yazilan), standards, droppedDirs, droppedStds, partStd, basis, suggested, evidence, signedDocs, noise, needsTechFile: dirs.some(d => dirKey(d) === '2006/42'),
    moduleA: type?.kind === 'machine' && type.key !== 'chainsaw' && yazilan.some(d => dirKey(d) === '2023/1230'), notified: type?.key === 'chainsaw',
    signName: sm ? sm[1].trim() : sign, signTitle: sm ? sm[2].split(/\s*[,;]\s*/).filter(x => x && !sameCo(x, manufacturer) && !companyKey(manufacturer).startsWith(companyKey(x) || '#') && !/^(co|ltd|inc)\.?/i.test(x)).map(x => x.trim()).join(', ') : '', dates,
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
  if (docDate && docDate > today) out.push({ label: 'Beyan tarihi', status: 'warn', note: `Beyan tarihi (${trDate(docDate)}) ileri bir tarih. Fabrika belgeyi o gün imzalamalı.` }); const ship = d.bl ?? d.etd; const shipName = d.bl ? 'konşimento (gemiye yükleme)' : 'tahmini yükleme (ETD)';
  if (docDate) {
    const lateCert = d.certs.filter(c => c.issue && c.issue > docDate);
    out.push(lateCert.length ? { label: 'Beyan ↔ sertifika / test raporu', status: 'bad', note: `Beyan tarihi (${trDate(docDate)}) dayandığı belgeden önce olamaz: ${lateCert.map(c => `${c.name} ${trDate(c.issue)}`).join(', ')}.` }
      : { label: 'Beyan ↔ sertifika / test raporu', status: d.certs.some(c => c.issue) ? 'ok' : 'warn', note: d.certs.some(c => c.issue) ? 'Beyan, dayandığı sertifika ve raporlardan sonra tarihli.' : 'Dosyada tarihli sertifika veya test raporu yok; beyanın dayanağını ekleyin.' });
    out.push(!ship ? { label: 'Beyan ↔ gemiye yükleme', status: 'warn', note: 'Konşimento veya ETD girilmemiş; beyan tarihi yüklemeden önce olmalı.' }
      : docDate > ship ? { label: 'Beyan ↔ gemiye yükleme', status: 'bad', note: `Beyan tarihi (${trDate(docDate)}) ${shipName} tarihinden (${trDate(ship)}) sonra. Ürün gemiye binmeden önce beyan düzenlenmiş olmalı; ithalat denetiminde (TAREKS/TSE) sorun çıkar.` }
      : { label: 'Beyan ↔ gemiye yükleme', status: 'ok', note: `Beyan, ${shipName} tarihinden (${trDate(ship)}) önce veya aynı gün.` });
    if (d.ci) out.push(docDate > d.ci ? { label: 'Beyan ↔ fatura', status: 'bad', note: `Beyan tarihi (${trDate(docDate)}) faturadan (${trDate(d.ci)}) sonra. Beyan, fatura ile aynı gün veya daha önce imzalanmış olmalı.` } : { label: 'Beyan ↔ fatura', status: 'ok', note: `Beyan fatura tarihinden (${trDate(d.ci)}) önce veya aynı gün.` });
  }
  for (const c of d.certs) if (c.expiry && ship && c.expiry < ship) out.push({ label: 'Sertifika geçerliliği', status: 'bad', note: `${c.name} ${trDate(c.expiry)} tarihinde sona ermiş; yükleme tarihinde (${trDate(ship)}) geçersiz.` });
  if (d.bl) for (const c of d.certs) if (c.issue && c.issue > d.bl && /rapor/i.test(c.name)) out.push({ label: 'Test raporu ↔ yükleme', status: 'bad', note: `${c.name} (${trDate(c.issue)}) konşimentodan (${trDate(d.bl)}) sonra tarihli. İthalat denetiminde test raporu yüklemeden sonraki tarihli olamaz.` });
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
