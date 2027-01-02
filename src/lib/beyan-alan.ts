// Declaration'ın alanları: taslak + kullanıcının kaydettiği düzeltmeler. Ekran, PDF ve fabrika bağlantısı aynı kaynağı kullanır.
import { trDate, type Draft } from './declaration';

export type Fields = { manufacturer: string; address: string; productName: string; brand: string; model: string; serial: string; year: string; directives: string; standards: string; basis: string; place: string; signName: string; signTitle: string; docNo: string; techFile: string; noise: string; v: string };
export type Importer = Record<string, string>;
/** Raporlardan kendiliğinden dolan alanlar. Kaydedilmiş taslakta kullanıcı değiştirmediyse yeni raporlarla yenilenir. */
export const OTO = ['directives', 'standards', 'basis', 'noise', 'year', 'docNo', 'productName', 'model'] as const;
export type Oto = Record<typeof OTO[number], string>;
const tek = (s: string) => [...new Set(s.split(/\s*,\s*/).filter(Boolean))].join(', ');
export function otoAlanlar(draft: Draft, today: string): Oto {
  const yuk = draft.dates.bl ?? draft.dates.etd;   // mal yüklendiyse üretim yılı yükleme yılından sonra olamaz
  return {
    directives: draft.lines.join('\n'), standards: draft.standards.join('\n'), noise: draft.noise, productName: draft.productName, model: draft.model,
    basis: draft.basis.filter(b => b.no).map(b => `${b.kind.replace(/^Sertifika/, 'Certificate').replace(/^Test raporu/, 'Test report').replace(/^AB tip onayı/, 'Engine EU type-approval')}: ${b.no}${b.issuer ? ' – ' + b.issuer : ''}${b.date ? ' (' + trDate(b.date) + ')' : ''}`).join('\n'),
    year: (yuk && yuk < today ? yuk : today).slice(0, 4),
    docNo: `DoC-${(draft.models.length > 1 ? draft.productName : draft.model).toUpperCase().replace(/[^A-Z0-9]+/g, '-')}-${today.slice(0, 4)}`,
  };
}
export function initialFields(draft: Draft, kayit: Record<string, unknown>, today: string, teknik = ''): Fields {
  const sf = kayit as Record<string, string>, oto = otoAlanlar(draft, today), eski = (kayit.oto ?? null) as Record<string, string> | null;
  const a = Object.fromEntries(OTO.map(k => [k, eski && sf[k] != null && sf[k] !== eski[k] ? sf[k] : oto[k]])) as Oto;
  const unvan = tek(sf.signTitle || draft.signTitle), ad = tek(sf.signName || draft.signName);
  return {
    ...a, manufacturer: sf.manufacturer ?? draft.manufacturer, address: sf.address || draft.address, brand: sf.brand || draft.brand, serial: sf.serial ?? '',
    place: sf.place || draft.place, signName: unvan && ad.endsWith(', ' + unvan) ? ad.slice(0, -unvan.length - 2) : ad, signTitle: unvan, techFile: sf.techFile || draft.techFile || teknik, v: '2',
  };
}
export const lines = (s: string) => s.split('\n').map(x => x.trim()).filter(Boolean);
export const importerLine = (i: Importer) => [i.unvan || 'MSY Professional', i.adres, i.tel && `Tel: ${i.tel}`, i.eposta].filter(Boolean).join(' · ');
/** İthalatçı adresi ayarlarda boşsa fatura veya konşimentodaki kendi adresiniz kullanılır. */
export const ithalatciDoldur = (i: Importer | null | undefined, adres: string): Importer => ({ ...(i ?? {}), adres: i?.adres || adres });
