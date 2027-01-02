// Test raporları model model: her ürün için hangi konunun raporu gerekli, hangisi dosyada?
import { productType, requiredDirs, supports } from './doc-rules';
import { dirKey } from './directives';
import { assignedTo, batteryOnly, readCovers, sameModel } from './models';

type Rec = Record<string, any>;
export type RaporDoc = { id: string; name: string; durum: 'ok' | 'motor' | 'elle' | 'kismi' | 'okunuyor' | 'hata' | 'anlasilmadi'; sertifika: boolean; motor?: string };
export type RaporSatir = { konu: string; ad: string; ipucu: string; docs: RaporDoc[]; opt: boolean; elde: boolean; eksik: boolean };
export type RaporModel = { model: string; satirlar: RaporSatir[] };
export const RAPOR_AD: Record<string, [string, string]> = {
  '2006/42': ['Makine güvenliği raporu', 'Üzerinde MD, EN 62841 veya EN ISO yazar.'],
  '2014/30': ['EMC raporu', 'Üzerinde EMC veya EN IEC 55014 yazar.'],
  '2011/65': ['RoHS raporu', 'Üzerinde RoHS veya IEC 62321 yazar.'],
  '2014/35': ['Elektrik güvenliği (LVD) raporu', 'Üzerinde LVD, EN 60335 veya EN 62368 yazar.'],
  '2016/1628': ['Motor emisyon belgesi', 'Motorun 2016/1628 tip onay numarası yazar.'],
  '2000/14': ['Gürültü ölçüm raporu', 'Ses gücü (LwA) değeri ve 2000/14 yazar.'],
};
const MSDS = /msds|sds\b|un ?38[.,]?3/i;
const motorAdi = (d: Rec) => (Array.isArray(d.ai_data?.models_covered) ? d.ai_data.models_covered : []).map((x: unknown) => String(x).trim()).filter(Boolean).slice(0, 5).join(', ');
/** Okuma 10 dakikadan uzun sürdüyse yarıda kalmıştır. */
export const yarida = (d: Rec) => d.ai_status === 'okunuyor' && Date.now() - new Date(d.ai_read_at ?? d.uploaded_at).getTime() > 600_000;

export function raporSlots(items: Rec[], docs: Rec[], kararlar: string[], today: string, eta: string | null, delivered: boolean): { rows: RaporModel[]; bos: string[]; eksik: number } {
  const live = docs.filter(d => !d.deleted_at && (d.doc_type === 'TR' || d.doc_type === 'CE')), rows: RaporModel[] = [], used = new Set<string>();
  for (const i of items) {
    const m = String(i.model ?? '').trim(); if (i.needs_cert === false || !m || rows.some(r => sameModel(r.model, m))) continue;
    const mine = live.filter(d => assignedTo(d, m) || readCovers(d, m)), satirlar: RaporSatir[] = [];
    if (batteryOnly(i.gtip)) {
      const l = live.filter(d => d.doc_type === 'TR' && MSDS.test(`${d.original_name} ${d.ai_data?.cert_kind ?? ''}`)); l.forEach(d => used.add(String(d.id)));
      satirlar.push({ konu: 'aku-msds-ve-un-38-3-ozeti', ad: 'Akü MSDS ve UN 38.3', ipucu: 'Taşıma için; armatör veya liman isteyebilir.', opt: true, elde: false, eksik: false, docs: l.map(d => ({ id: String(d.id), name: d.original_name, durum: d.ai_status === 'hata' || yarida(d) ? 'hata' : d.ai_status === 'bekliyor' || d.ai_status === 'okunuyor' ? 'okunuyor' : 'ok', sertifika: false })) });
    } else {
      // Yeni makine yönetmeliği (2023/1230) için de aynı güvenlik raporu istenir; iki ayrı satır açılmaz
      const konular = [...new Set(requiredDirs(productType(i.description, i.gtip), today, eta, delivered).map(d => dirKey(d)).map(k => k === '2023/1230' ? '2006/42' : k))].filter(k => RAPOR_AD[k]);
      for (const k of konular) {
        const l: RaporDoc[] = [];
        for (const d of mine) {
          const hedef = d.source_path === 'istenen:' + k, s = d.ai_status === 'okundu' && d.ai_data ? supports(d.ai_data, k) : null;
          // Motor tip onayı makineye değil motora verilir: üzerinde makine modeli hiç yazmaz, motor adı yazar
          const motor = k === '2016/1628' && s === 'tam' && !readCovers(d, m);
          const durum = motor ? 'motor' as const : s === 'tam' ? (readCovers(d, m) || d.doc_type === 'CE' ? 'ok' as const : 'elle' as const) : s === 'kismi' ? 'kismi' as const : !hedef ? null : d.ai_status === 'hata' || yarida(d) ? 'hata' as const : d.ai_status === 'okundu' ? 'anlasilmadi' as const : 'okunuyor' as const;
          // Kullanıcının bu modele bağladığı ama üzerinde bu model yazmayan rapor: yeterli sayılır, açıkça belirtilir; modeli yazan rapor varsa gösterilmez
          if (durum) { l.push({ id: String(d.id), name: d.original_name, durum, sertifika: d.doc_type === 'CE', ...(motor ? { motor: motorAdi(d) } : {}) }); used.add(String(d.id)); }
        }
        const tamam = l.some(x => x.durum === 'ok' || x.durum === 'motor'), elle = l.some(x => x.durum === 'elle'), elde = kararlar.includes('belgem:' + k);
        satirlar.push({ konu: k, ad: RAPOR_AD[k][0], ipucu: RAPOR_AD[k][1], docs: tamam ? l.filter(x => x.durum === 'ok' || x.durum === 'motor') : l, opt: false, elde, eksik: !tamam && !elle && !elde && !l.some(x => x.durum === 'okunuyor') });
      }
    }
    if (satirlar.length) rows.push({ model: m, satirlar });
  }
  return { rows, bos: live.filter(d => d.doc_type === 'TR' && !used.has(String(d.id))).map(d => String(d.id)), eksik: rows.reduce((n, r) => n + r.satirlar.filter(s => s.eksik).length, 0) };
}
