// Declaration'ın alanları: taslak + kullanıcının kaydettiği düzeltmeler. Ekran, PDF ve fabrika bağlantısı aynı kaynağı kullanır.
import { trDate, type Draft } from './declaration';

export type Fields = { manufacturer: string; address: string; productName: string; brand: string; model: string; serial: string; year: string; directives: string; standards: string; basis: string; place: string; signName: string; signTitle: string; docNo: string; techFile: string; noise: string; v: string };
export type Importer = Record<string, string>;
export function initialFields(draft: Draft, sf: Record<string, string>, today: string, teknik = ''): Fields {
  const yuk = draft.dates.bl ?? draft.dates.etd;   // mal yüklendiyse üretim yılı yükleme yılından sonra olamaz
  return {
    manufacturer: sf.manufacturer ?? draft.manufacturer, address: sf.address || draft.address, productName: sf.productName ?? draft.productName,
    brand: sf.brand || draft.brand, model: sf.model ?? draft.model, serial: sf.serial ?? '', year: sf.year ?? (yuk && yuk < today ? yuk : today).slice(0, 4),
    directives: sf.directives?.replace(/ \((until|from) \d{1,2} \w+ \d{4}\)/g, '') ?? draft.lines.join('\n'), standards: sf.standards ?? draft.standards.join('\n'),
    basis: sf.basis ?? draft.basis.filter(b => b.no).map(b => `${b.kind.replace(/^Sertifika/, 'Certificate').replace(/^Test raporu/, 'Test report').replace(/^AB tip onayı/, 'Engine EU type-approval')}: ${b.no}${b.issuer ? ' – ' + b.issuer : ''}${b.date ? ' (' + trDate(b.date) + ')' : ''}`).join('\n'),
    place: sf.place || draft.place, signName: sf.signName || draft.signName, signTitle: sf.signTitle || draft.signTitle,
    docNo: sf.docNo ?? `DoC-${(draft.models.length > 1 ? draft.productName : draft.model).toUpperCase().replace(/[^A-Z0-9]+/g, '-')}-${today.slice(0, 4)}`,
    techFile: sf.techFile || draft.techFile || teknik, noise: sf.noise ?? draft.noise, v: '2',
  };
}
export const lines = (s: string) => s.split('\n').map(x => x.trim()).filter(Boolean);
export const importerLine = (i: Importer) => [i.unvan || 'MSY Professional', i.adres, i.tel && `Tel: ${i.tel}`, i.eposta].filter(Boolean).join(' · ');
/** İthalatçı adresi ayarlarda boşsa fatura veya konşimentodaki kendi adresiniz kullanılır. */
export const ithalatciDoldur = (i: Importer | null | undefined, adres: string): Importer => ({ ...(i ?? {}), adres: i?.adres || adres });
