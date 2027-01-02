// Ürün etiketi ↔ aynı modelin CE sertifikası, declaration'ı ve test raporları. Bilgi bir tarafta okunamadıysa "uyumlu" denmez.
import { coversModel, extraLabels, imzaBelirsiz, readCovers, batteryOnly } from './models';
import { companyKey, productType } from './doc-rules';

type Rec = Record<string, any>;
export type LceRow = { ad: string; etiket: string; belge: string; status: 'ok' | 'fark' | 'yok' };
export type Lce = { model: string; status: 'ok' | 'fark' | 'yok' | 'kismi' | 'gerekmez'; note: string; rows: LceRow[]; docs: { id: string; name: string }[] };
const uniq = (a: unknown[]) => [...new Set(a.map(x => String(x ?? '').trim()).filter(x => x && !/^(n\/?a|null|-|—)$/i.test(x)))];
const volts = (s: string) => [...s.matchAll(/(\d+(?:[.,]\d+)?)\s*V(?![a-z])/gi)].map(m => Number(m[1].replace(',', '.')));
/** Aynı lityum akünün iki yazılışı mı? n hücre: normal n×3,6 ya da n×3,7 V, tam dolu n×4,2 V (ör. 18.5V ve 21V = 5 hücre). */
export const ayniPaket = (a: number, b: number) => { const lo = Math.min(a, b), hi = Math.max(a, b), n = Math.round(hi / 4.2); return n > 0 && Math.abs(hi - n * 4.2) < 0.11 && [3.6, 3.7].some(h => Math.abs(lo - n * h) < 0.11); };
const key = (s: string) => companyKey(s).replace(/ /g, '');
const same = (a: string, b: string) => { const x = key(a), y = key(b); return !!x && !!y && (x === y || (Math.min(x.length, y.length) >= 3 && (x.startsWith(y) || y.startsWith(x)))); };

export function labelVsCe(items: Rec[], docs: Rec[]): Lce[] {
  const live = docs.filter(d => !d.deleted_at && d.ai_status === 'okundu' && d.ai_data), out: Lce[] = [];
  for (const i of items) {
    const m = String(i.model ?? ''); if (i.needs_cert === false || !m || out.some(x => x.model === m)) continue;
    const lab: Rec[] = live.filter(d => d.doc_type === 'ET').flatMap(d => [
      ...((d.label_kind ?? d.ai_data.label_type) !== 'koli' && coversModel(d.ai_data.model, m) ? [{ ...((d.ai_data.labels ?? []) as Rec[]).find(l => coversModel(l?.model, m)), ...d.ai_data }] : []),
      ...extraLabels(d).filter(l => l.label_type !== 'koli' && coversModel(l.model, m)).map(l => ({ ...l, brand: l.brand ?? d.ai_data.brand }))]);
    if (!lab.length) continue;
    const ev = live.filter(d => ['CE', 'UB', 'TR'].includes(d.doc_type) && readCovers(d, m) && !imzaBelirsiz(d)), ce = ev.filter(d => d.doc_type !== 'TR');
    const base = { model: m, docs: ev.map(d => ({ id: String(d.id), name: String(d.original_name) })) };
    const pil = batteryOnly(i.gtip), benzin = !!productType(i.description, i.gtip)?.petrol;   // benzinli üründe voltaj karşılaştırılmaz
    if (!ce.length) { const isaret = lab.some(l => l.ce_mark);
      out.push({ ...base, rows: [], status: pil ? 'gerekmez' : 'yok', note: pil ? 'Akü için CE belgesi ithalatta aranmaz.' : isaret ? 'Etikette CE işareti var, ama dosyada bu modelin CE sertifikası veya declaration’ı yok.' : 'Dosyada bu modelin CE sertifikası veya declaration’ı yok.' }); continue; }
    const row = (ad: string, e: string[], b: string[], eq: (a: string[], c: string[]) => boolean): LceRow => ({ ad, etiket: e.join(' / ') || 'okunamadı', belge: b.join(' / ') || 'yazmıyor', status: !e.length || !b.length ? 'yok' : eq(e, b) ? 'ok' : 'fark' });
    const isim = (a: string[], c: string[]) => a.every(x => c.some(y => same(x, y)));
    const rows: LceRow[] = [{ ad: 'Model', etiket: m, belge: m, status: 'ok' },
      row('Üretici', uniq(lab.map(l => l.manufacturer_name)), uniq(ev.map(d => d.ai_data.manufacturer)), isim),
      row('Marka', uniq(lab.map(l => l.brand)), uniq(ev.map(d => d.ai_data.brand)), isim),
      ...(benzin ? [] : [row('Voltaj', uniq(lab.map(l => l.voltage)), uniq(ev.map(d => d.ai_data.rated_voltage)), (a, c) => { const v = c.flatMap(volts); return a.every(x => { const n = volts(x); return n.length > 0 && n.some(y => v.includes(y) || (pil && v.some(z => ayniPaket(y, z)))); }); })])];
    const vr = rows[3] as LceRow | undefined, ev2 = vr?.etiket.match(/\d/) ? volts(vr.etiket) : [], bv = volts(vr?.belge ?? ''), cift = vr?.status === 'ok' && ev2.some(y => !bv.includes(y));   // normal ve tam dolu voltaj yazılmış
    const fark = rows.filter(r => r.status === 'fark').map(r => r.ad.toLocaleLowerCase('tr')), yok = rows.filter(r => r.status === 'yok').map(r => r.ad.toLocaleLowerCase('tr')), asil = yok.filter(x => x !== 'marka');   // sertifikalarda marka çoğu zaman yazmaz
    out.push({ ...base, rows, status: fark.length ? 'fark' : asil.length ? 'kismi' : 'ok', note: (fark.length ? `Farklı: ${fark.join(', ')}.` : !asil.length && yok.length ? `Model${benzin ? '' : ', üretici'} ${benzin ? 've üretici' : 've voltaj'} aynı. Marka karşılaştırılamadı.` : yok.length ? `Karşılaştırılamayan: ${yok.join(', ')}. Diğerleri aynı.` : (benzin ? 'Model, üretici ve marka aynı.' : 'Model, üretici, marka ve voltaj aynı.')) + (cift && vr ? ` Voltaj iki türlü yazılmış (${vr.etiket} ve ${vr.belge}): biri akünün normal, öbürü tam dolu voltajı. Sorun değil.` : '') });
  }
  return out;
}
const konusu = (d: Rec, k: string) => (d.ai_data.directives ?? []).some((x: string) => String(x).includes(k));
/** Declaration’a yazılacak numara veya değer eski okumada yok: bir kez daha okunur (_ek: denendi). */
const beyanEksik = (d: Rec) => !d.ai_data._ek && ((d.doc_type === 'CE' && !d.ai_data.cert_no) || (d.doc_type === 'TR' && ((konusu(d, '2016/1628') && !d.ai_data.approval_no) || (konusu(d, '2000/14') && !d.ai_data.lwa_guaranteed))));
/** Bu karşılaştırmadan önce okunmuş, eksik alanlı belgeler. */
export const eksikOkuma = (docs: Rec[]) => docs.filter(d => !d.deleted_at && d.ai_status === 'okundu' && d.ai_data && (d.doc_type === 'ET' ? !('labels' in d.ai_data) || !('manufacturer_name' in d.ai_data) : ['CE', 'TR'].includes(d.doc_type) && (!('rated_voltage' in d.ai_data) || beyanEksik(d)))).map(d => String(d.id));
