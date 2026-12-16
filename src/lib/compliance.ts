// Sertifika ve etiket kontrolü (Aşama 7). Yapay zekâ okur; kurallar burada.
type AnyRec = Record<string, any>;
export type CItem = { doc: string; label: string; status: 'ok' | 'bad' | 'warn'; note: string };
const normModel = (m: unknown) => String(m ?? '').toUpperCase().replace(/[\s_]/g, '');
const words = (s: unknown) => new Set(String(s ?? '').toUpperCase().replace(/CO\.?|LTD\.?|LIMITED|COMPANY|CORP\.?|INC\.?|GROUP|TRADING|INDUSTRY|INDUSTRIAL|TECHNOLOGY|MANUFACTUR\w*|[,.()&]/g, ' ').split(/\s+/).filter(w => w.length >= 3));

export function checkCertificate(cert: AnyRec, models: string[], supplierName: string, todayIso: string, opts: { skipModels?: boolean; doc?: string; skipDirs?: boolean } = {}): CItem[] {
  const out: CItem[] = []; const doc = opts.doc ?? cert.cert_kind ?? 'Sertifika';
  if (opts.skipModels) models = [];   // Uygunluk beyanı ürün bazında ayrıca kontrol edilir
  const covered = (cert.models_covered ?? []).map(normModel);
  const missing = models.filter(m => !covered.some((c: string) => c === normModel(m) || (c.endsWith('*') && normModel(m).startsWith(c.slice(0, -1)))));
  if (!opts.skipModels) out.push(missing.length ? { doc, label: 'Model kapsamı', status: 'bad', note: `Belgede şu model(ler) yok: ${missing.join(', ')}. Belgede geçenler: ${(cert.models_covered ?? []).join(', ') || '—'}` }
    : { doc, label: 'Model kapsamı', status: 'ok', note: 'Dosyadaki tüm modeller belgede geçiyor.' });
  if (cert.manufacturer) {
    const a = words(cert.manufacturer), b = words(supplierName);
    const same = [...a].some(w => b.has(w));
    out.push({ doc, label: 'Üretici adı', status: same ? 'ok' : 'warn', note: same ? `Üretici: ${cert.manufacturer}` : `Belgedeki üretici (${cert.manufacturer}) tedarikçi unvanından (${supplierName}) farklı. Üretici başka firma olabilir; teyit edin.` });
  }
  if (cert.issue_date) out.push(cert.issue_date > todayIso ? { doc, label: 'Tarih', status: 'bad', note: `Belge tarihi (${cert.issue_date}) ileri bir tarih.` } : { doc, label: 'Tarih', status: 'ok', note: `Düzenleme tarihi ${cert.issue_date.split('-').reverse().join('.')}` });
  if (cert.result === 'fail') out.push({ doc, label: 'Test sonucu', status: 'bad', note: 'Rapor sonucu “başarısız” görünüyor.' });
  const st = (cert.standards ?? []).join(' ').toUpperCase(), dir = (cert.directives ?? []).join(' ');
  // Ürün kartında zorunlu direktifler tanımlıysa genel tahmin yerine o liste kullanılır (uygunluk beyanı karşılaştırmasında)
  if ((cert.cert_kind === 'DoC' || doc === 'DoC') && !opts.skipDirs) {
    const need = [['2006/42', 'Makine (MD)'], ['2014/30', 'EMC'], ['2011/65', 'RoHS']];
    const lack = need.filter(([k]) => !dir.includes(k)).map(([, l]) => l);
    out.push({ doc, label: 'Direktifler', status: lack.length ? 'warn' : 'ok', note: lack.length ? `Beyanda şu direktif(ler) görünmüyor: ${lack.join(', ')}. Ürüne uygulanıp uygulanmadığını kontrol edin.` : 'Makine, EMC ve RoHS direktifleri beyanda var.' });
  }
  if (cert.cert_kind === 'EMC' && !/55014/.test(st)) out.push({ doc, label: 'EMC standardı', status: 'warn', note: 'Elektrikli el aletleri için genellikle EN IEC 55014-1/-2 beklenir.' });
  if ((cert.cert_kind === 'MD' || cert.cert_kind === 'LVD') && !/62841|60745|60335/.test(st)) out.push({ doc, label: 'Güvenlik standardı', status: 'warn', note: 'El aletleri için EN 62841 serisi, şarj cihazları için EN 60335 beklenir.' });
  if (cert.cert_kind === 'RoHS' && !/63000|62321/.test(st)) out.push({ doc, label: 'RoHS standardı', status: 'warn', note: 'RoHS için genellikle EN IEC 63000 beklenir.' });
  return out;
}

export function checkLabel(l: AnyRec, models: string[]): CItem[] {
  const doc = l.label_type === 'koli' ? 'Koli etiketi' : 'Ürün etiketi';
  const b = (k: string, lbl: string, warnOnly = false): CItem => ({ doc, label: lbl, status: l[k] ? 'ok' : warnOnly ? 'warn' : 'bad', note: l[k] ? 'Var' : 'Görünmüyor' });
  const out: CItem[] = [];
  if (l.model) out.push({ doc, label: 'Model', status: models.map(normModel).includes(normModel(l.model)) ? 'ok' : 'bad', note: models.map(normModel).includes(normModel(l.model)) ? l.model : `Etiketteki model (${l.model}) dosyadaki modeller arasında yok.` });
  out.push(b('ce_mark', 'CE işareti'));
  if (l.label_type !== 'koli') out.push(b('weee_mark', 'WEEE işareti (çöp kutusu)'));
  // Koli etiketinde ithalatçı, üretici ve parti/seri bilgisi aranmaz (yalnızca ürün etiketinde).
  if (l.label_type !== 'koli') {
    out.push(b('importer_info', 'İthalatçı adı ve adresi'));
    out.push(b('manufacturer_info', 'Üretici bilgisi', true));
    out.push(b('batch_or_serial', 'Parti / seri numarası', true));
  }
  if (l.voltage != null || l.label_type !== 'koli') out.push({ doc, label: 'Teknik değerler (V vb.)', status: l.voltage ? 'ok' : 'warn', note: l.voltage ? String(l.voltage) : 'Görünmüyor' });
  return out;
}
