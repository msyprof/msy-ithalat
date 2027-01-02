// Sertifika ve etiket kontrolü (Aşama 7). Yapay zekâ okur; kurallar burada.
import { matchModels, coversModel, sameModel, normModel } from './models';
import { fold, productType, requiredDirs, hasReg, isFuture } from './doc-rules';
import { dirKey } from './directives';
import { dirName } from './declaration';
type AnyRec = Record<string, any>;
export type CItem = { doc: string; label: string; status: 'ok' | 'bad' | 'warn'; note: string };
/** İki kelime aynı mı? Yazım hatası hoş görülür: ZANLİ = ZHANLI, YONKGANK = YONGKANG. */
const benzer = (a: string, b: string) => {
  if (a === b) return true; const n = Math.min(a.length, b.length), izin = n >= 8 ? 3 : n >= 5 ? 1 : 0; if (!izin || Math.abs(a.length - b.length) > izin) return false;
  let p = Array.from({ length: b.length + 1 }, (_, k) => k);
  for (let i = 1; i <= a.length; i++) { const q = [i]; for (let k = 1; k <= b.length; k++) q[k] = Math.min(p[k] + 1, q[k - 1] + 1, p[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1)); p = q; }
  return p[b.length] <= izin;
};
/** Firmayı ayırt etmeyen kelimeler: şirket türü, iş kolu ve şehir. */
const GENEL = ['limited', 'company', 'corp', 'corporation', 'group', 'trading', 'trade', 'industry', 'industrial', 'industries', 'technology', 'manufacturing', 'manufactury', 'manufacturer', 'manufacture', 'machinery', 'machine', 'tools', 'tool', 'electric', 'import', 'export', 'hardware', 'factory', 'yongkang', 'zhejiang', 'ningbo', 'jinhua', 'hangzhou', 'shanghai', 'china'];
const words = (s: unknown) => { const l = fold(s).split(/[^a-z0-9]+/).filter(w => w.length >= 3 && w !== 'ltd' && w !== 'inc'), oz = l.filter(w => !GENEL.some(g => benzer(w, g))); return oz.length ? oz : l; };
/** Belgedeki firma ile tedarikçi kaydı aynı firma mı? */
export const ayniFirma = (a: unknown, b: unknown) => { const y = words(b); return words(a).some(w => y.some(z => benzer(w, z))); };

function modelRow(doc: string, written: string[], models: string[], assigned: string[]): CItem {
  const label = 'Model', w = written.map(String).filter(Boolean), mine = models.filter(m => assigned.some(a => sameModel(a, m)));
  const miss = mine.filter(m => !coversModel(w, m)), found = models.filter(m => coversModel(w, m));
  if (!w.length) return { doc, label, status: 'warn', note: 'Belgede model adı okunamadı. Belgeyi açıp modeli gözle kontrol edin.' };
  if (miss.length) return { doc, label, status: 'bad', note: `Bu belge ${miss.join(', ')} için yüklendi ama üzerinde bu model yazmıyor. Belgede yazan: ${w.join(', ')}. Yanlış belgeyse silip doğrusunu yükleyin; doğruysa üreticiden modeli yazan belge isteyin.` };
  if (found.length) return { doc, label, status: 'ok', note: `Bu belge şu kalem için: ${found.join(', ')}` };
  return { doc, label, status: 'bad', note: `Belgede yazan model (${w.join(', ')}) bu dosyadaki kalemlerin hiçbiri değil. Başka ürünün belgesi olabilir.` };
}

export function checkCertificate(cert: AnyRec, models: string[], supplierName: string, todayIso: string, opts: { skipModels?: boolean; doc?: string; skipDirs?: boolean; assigned?: string[]; until?: string | null; closed?: boolean; items?: AnyRec[]; ship?: string | null; elimde?: string[] } = {}): CItem[] {
  const out: CItem[] = []; const doc = opts.doc ?? cert.cert_kind ?? 'Sertifika';
  // Her belge yalnızca kendi kalemini kapsar; başka kalemlerin bu belgede geçmemesi sorun değildir. Belgesi olmayan kalemler ayrıca listelenir.
  // Motor tip onayı (2016/1628) motora verilir: makine modeli yazmaz. Dosyada benzinli ürün varsa sorun değildir
  const motorlar = (cert.models_covered ?? []).map(String).filter(Boolean), benzinli = (opts.items ?? []).filter(i => productType(i.description, i.gtip)?.petrol).map(i => String(i.model));
  const motorBelgesi = (cert.directives ?? []).some((x: string) => dirKey(String(x)) === '2016/1628') && benzinli.length > 0 && !models.some(m => coversModel(motorlar, m));
  if (!opts.skipModels) out.push(motorBelgesi ? { doc: 'Motor emisyon belgesi', label: 'Model', status: 'ok', note: `Bu belge motora verilir, makine modeli yazmaz. Belgedeki motor: ${motorlar.join(', ') || 'okunamadı'}. ${[...new Set(benzinli)].join(', ')} üzerindeki motorun adı bunlardan biri olmalı.` } : modelRow(doc, cert.models_covered ?? [], models, opts.assigned ?? []));
  if (/^\s*same\s+as/i.test(String(cert.manufacturer ?? ''))) cert = { ...cert, manufacturer: cert.holder ?? cert.applicant ?? null };   // “Same as holder”: üretici, belge sahibidir
  if (cert.manufacturer) {
    const same = ayniFirma(cert.manufacturer, supplierName);
    out.push({ doc, label: 'Üretici adı', status: same ? 'ok' : 'warn', note: same ? `Üretici: ${cert.manufacturer}` : `Belgedeki üretici (${cert.manufacturer}) tedarikçi unvanından (${supplierName}) farklı. Üretici başka firma olabilir; teyit edin.` });
  }
  if (cert.issue_date) out.push(cert.issue_date > todayIso ? { doc, label: 'Tarih', status: 'bad', note: `Belge tarihi (${cert.issue_date}) ileri bir tarih.` } : { doc, label: 'Tarih', status: 'ok', note: `Düzenleme tarihi ${cert.issue_date.split('-').reverse().join('.')}` });
  // Geçerlilik: bugün ve malın varacağı tarih için. Teslim edilmiş dosyada sonradan dolan belge sorun sayılmaz.
  const exp = String(cert.expiry_date ?? '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(exp) && !opts.closed) {
    const tr = exp.split('-').reverse().join('.'), left = Math.round((Date.parse(exp) - Date.parse(todayIso)) / 864e5), label = 'Geçerlilik';
    out.push(left < 0 ? { doc, label, status: 'bad', note: `Belgenin süresi ${tr} tarihinde dolmuş. Üreticiden yenisini isteyin.` }
      : opts.until && exp < opts.until ? { doc, label, status: 'bad', note: `Belge ${tr} tarihinde doluyor, mal ${opts.until.split('-').reverse().join('.')} tarihinde varacak. Varışta süresi dolmuş olacak; yenisini isteyin.` }
      : left <= 60 ? { doc, label, status: 'warn', note: `Belgenin süresi ${left === 0 ? 'bugün' : left + ' gün sonra'} doluyor (${tr}).` }
      : { doc, label, status: 'ok', note: `${tr} tarihine kadar geçerli.` });
  }
  if (cert.result === 'fail') out.push({ doc, label: 'Test sonucu', status: 'bad', note: 'Rapor sonucu “başarısız” görünüyor.' });
  const st = (cert.standards ?? []).join(' ').toUpperCase(), have = (cert.directives ?? []).map((x: string) => dirKey(String(x)));
  if (opts.ship && cert.issue_date && cert.issue_date > opts.ship) out.push({ doc, label: 'Tarih ↔ yükleme', status: 'bad', note: `Belge tarihi (${cert.issue_date.split('-').reverse().join('.')}) malın yüklendiği tarihten (${opts.ship.split('-').reverse().join('.')}) sonra. İthalat denetiminde taşıma belgesinden sonraki tarih kabul edilmez.` });
  // Ürün kartında zorunlu direktifler tanımlıysa genel tahmin yerine o liste kullanılır (uygunluk beyanı karşılaştırmasında)
  if ((cert.cert_kind === 'DoC' || doc === 'DoC') && !opts.skipDirs) {
    // Zorunlular ürün türüne göre: elektrikli alet, akü ve elektriksiz alet aynı listeyle değerlendirilmez
    const its = (opts.items ?? []).filter(i => coversModel(cert.models_covered ?? [], String(i.model)));
    const need = [...new Set(its.flatMap(i => requiredDirs(productType(i.description, i.gtip), todayIso, opts.until ?? null, !!opts.closed)).map(dirKey))].filter(k => !isFuture(k, todayIso));
    const lack = need.filter(k => !hasReg(have, k) && !(opts.elimde ?? []).includes(k)).map(k => dirName(k)[1]);
    if (need.length)
    out.push({ doc, label: 'Direktifler', status: lack.length ? 'warn' : 'ok', note: lack.length ? `Beyanda yazmayan mevzuat: ${lack.join(', ')}. Üreticiden düzeltilmiş beyan isteyin.` : 'Bu ürün türü için gereken mevzuat beyanda var.' });
  }
  if (cert.cert_kind === 'EMC' && !/55014|14982/.test(st)) out.push({ doc, label: 'EMC standardı', status: 'warn', note: 'Elektrikli el aletleri için genellikle EN IEC 55014-1/-2 beklenir.' });
  if ((cert.cert_kind === 'MD' || cert.cert_kind === 'LVD') && !/62841|60745|60335|11806|11681/.test(st)) out.push({ doc, label: 'Güvenlik standardı', status: 'warn', note: 'El aletleri için EN 62841 serisi, şarj cihazları için EN 60335 beklenir.' });
  if (cert.cert_kind === 'RoHS' && !/63000|62321/.test(st)) out.push({ doc, label: 'RoHS standardı', status: 'warn', note: 'RoHS için genellikle EN IEC 63000 beklenir.' });
  return out;
}

export function checkLabel(l: AnyRec, models: string[], items: AnyRec[] = [], opts: { kind?: string | null; assigned?: string[] } = {}): CItem[] {
  if (opts.kind) l = { ...l, label_type: opts.kind };
  // Hangi modelin etiketi olduğu her satırda görünsün: "Ürün etiketi · 8520"
  const lm = l.model ? String(l.model).trim() : '';
  const doc = (l.label_type === 'koli' ? 'Koli etiketi' : 'Ürün etiketi') + ' · ' + (lm || 'model okunamadı');
  const { found, unknown } = matchModels(lm, models);
  const names = found.map(m => { const d = items.find(i => sameModel(i.model, m))?.description; return d ? `${m} (${d})` : m; });
  const wrong = models.filter(m => (opts.assigned ?? []).some(a => sameModel(a, m)) && !found.includes(m));
  const detail = [l.brand && `Marka: ${l.brand}`, l.voltage && `Voltaj: ${l.voltage}`, l.power_or_speed && `Güç/devir: ${l.power_or_speed}`, l.made_in && `Menşe: ${l.made_in}`, l.qty_in_carton && `Kolide: ${l.qty_in_carton} adet`, l.gross_weight_kg && `Brüt: ${l.gross_weight_kg} kg`].filter(Boolean).join(' · ');
  const b = (k: string, lbl: string, warnOnly = false): CItem => ({ doc, label: lbl, status: l[k] ? 'ok' : warnOnly ? 'warn' : 'bad', note: l[k] ? 'Var' : 'Görünmüyor' });
  const out: CItem[] = [];
  const son = detail ? ` · ${detail}` : '';
  const row = (status: CItem['status'], note: string) => out.push({ doc, label: 'Model', status, note: note + son });
  if (!lm) row('bad', 'Etikette model numarası okunamadı. Model numarası etikette açıkça yazmalı.');
  else if (wrong.length) row('bad', `Bu etiket ${wrong.join(', ')} için yüklendi ama etikette “${lm}” yazıyor. Yanlış fotoğrafsa silip doğrusunu yükleyin.`);
  else if (found.length > 1 && !unknown.length) row('ok', `Set etiketi: ${names.join(' ve ')} aynı ${l.label_type === 'koli' ? 'kolide' : 'etikette'}. ${found.length === 2 ? 'İkisi' : 'Hepsi'} de dosyada var.`);
  else if (found.length && !unknown.length) row('ok', `Bu etiket şu kalem için: ${names.join(', ')}`);
  else if (found.length) row('warn', `Etikette “${lm}” yazıyor. ${found.join(', ')} dosyada var, ${unknown.join(', ')} dosyada yok. Dosyaya eklenmemiş bir ürün olabilir.`);
  else row('bad', `Etikette “${lm}” yazıyor ama bu dosyada böyle bir kalem yok. Başka ürünün etiketi olabilir ya da kalemdeki model adı farklı yazılmıştır.`);
  // CE ürünün üzerinde aranır; kolide olması yararlıdır ama ürün üzerindeyse zorunlu değildir
  out.push(l.label_type === 'koli' && !l.ce_mark ? { doc, label: 'CE işareti', status: 'warn', note: 'Kolide görünmüyor. Ürünün üzerinde CE varsa sorun değildir.' } : b('ce_mark', 'CE işareti'));
  if (l.label_type !== 'koli' && 'production_year' in l) out.push({ doc, label: 'Üretim (yapım) yılı', status: l.production_year ? 'ok' : 'warn', note: l.production_year ? String(l.production_year) : 'Görünmüyor. Makine Emniyeti Yönetmeliği yapım yılının ürün üzerinde yazmasını ister.' });
  if (l.label_type !== 'koli') out.push(b('weee_mark', 'WEEE işareti (çöp kutusu)'));
  // Koli etiketinde ithalatçı, üretici ve parti/seri bilgisi aranmaz (yalnızca ürün etiketinde).
  if (l.label_type !== 'koli') {
    out.push(b('importer_info', 'İthalatçı adı ve adresi'));
    out.push(b('manufacturer_info', 'Üretici bilgisi', true));
    out.push(b('batch_or_serial', 'Parti / seri numarası', true));
  }
  if (l.voltage != null || l.label_type !== 'koli') {
    // Benzinli üründe voltaj olmaz; motor gücü veya devir yeterlidir
    const benzin = found.some(m => { const i = items.find(x => sameModel(x.model, m)); return !!i && !!productType(i.description, i.gtip)?.petrol; }), deger = l.voltage || (benzin ? l.power_or_speed : null);
    out.push({ doc, label: benzin ? 'Teknik değerler (güç, devir)' : 'Teknik değerler (V vb.)', status: deger ? 'ok' : 'warn', note: deger ? String(deger) : 'Görünmüyor' });
  }
  return out;
}
/** Bir üründe birden çok etiket olabilir (ön plaka + ithalatçı etiketi). Bilgi fotoğraflardan birinde varsa tamamdır; hiçbirinde yoksa bir kez yazılır. */
export function etiketBirlestir<T extends CItem>(rows: (T & { docId: string; name: string })[]): (T & { docId: string; name: string })[] {
  const ana = (r: CItem) => r.doc.startsWith('Ürün etiketi') && r.label !== 'Model' && !r.doc.endsWith('okunamadı'), model = (r: CItem) => normModel(r.doc.split(' · ').slice(1).join(' · '));
  const key = (r: CItem) => model(r) + '|' + r.label, grup = new Map<string, (T & { docId: string; name: string })[]>();
  for (const r of rows) if (ana(r)) grup.set(key(r), [...(grup.get(key(r)) ?? []), r]);
  return rows.flatMap(r => {
    const g = ana(r) ? grup.get(key(r))! : []; if (g.length < 2 || r.status === 'ok') return [r];
    const var_ = g.find(x => x.status === 'ok'); if (var_) return [{ ...r, status: 'ok' as const, note: `Bu ürünün öbür etiketinde var (${var_.name})` }];
    const en = g.find(x => x.status === 'bad') ?? g[0]; return r === en ? [{ ...r, note: `${r.note.replace(/\.$/, '')}. ${g.length} fotoğrafın hiçbirinde okunamadı.` }] : [];
  });
}
