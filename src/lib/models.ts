// Model adı eşleştirme (tarayıcıda ve sunucuda kullanılır).
// Tedarikçiler modeli farklı yazabilir: "MSY BS2600", "BS-2600", "BS2600+BS6100" (iki ürünün set kolisi).
export const normModel = (m: unknown) => String(m ?? '').toUpperCase().replace(/[\s_]/g, '').replace(/[–—]/g, '-').replace(/^MSY-?(?=[0-9A-Z])/, '');
const bare = (m: unknown) => normModel(m).replace(/-/g, '');
export const sameModel = (a: unknown, b: unknown) => { const x = bare(a); return !!x && x === bare(b); };
/** "BS2600+BS6100", "BS2600 / BS6100", "BS2600, BS6100" → ayrı modeller. */
export const modelParts = (s: unknown) => String(s ?? '').split(/[+,;&/\n]|\s+(?:ve|and)\s+/i).map(x => x.trim()).filter(x => bare(x));
const hits = (one: string, m: string) => {
  if (sameModel(one, m) || modelParts(m).some(p => sameModel(one, p))) return true;
  return one.trim().endsWith('*') && bare(one).length > 2 && bare(m).startsWith(bare(one).slice(0, -1));
};
/** Belgedeki model yazısını dosyadaki modellerle eşleştirir. Önce yazının tamamına, olmazsa parçalarına bakar. */
export function matchModels(text: unknown, fileModels: string[]): { found: string[]; unknown: string[] } {
  const t = String(text ?? '').trim(); if (!bare(t)) return { found: [], unknown: [] };
  const whole = fileModels.filter(m => sameModel(t, m)); if (whole.length) return { found: whole, unknown: [] };
  const found = new Set<string>(), unknown: string[] = [];
  for (const p of modelParts(t)) { const h = fileModels.filter(m => hits(p, m)); if (h.length) h.forEach(m => found.add(m)); else unknown.push(p); }
  return { found: [...found], unknown };
}
export const coversModel = (list: unknown, m: string) => (Array.isArray(list) ? list : list ? [list] : []).some(x => matchModels(x, [m]).found.length > 0);

type Rec = Record<string, any>;
export type Slot = 'CE' | 'UB' | 'urun' | 'koli';
export type SlotDoc = { id: string; name: string; status: string; mismatch: boolean };
export type SlotCell = { docs: SlotDoc[]; pending: boolean; opt?: boolean };
/** Yalnızca pil tebliğine (ÜGD …/15, Ticaret Bakanlığı) tabi aküler: CE belgesi ve uygunluk beyanı ithalatta aranmaz. 8507.60.00.00.40 ayrıca CE tebliğindedir. */
export const batteryOnly = (gtip: unknown) => { const g = String(gtip ?? '').replace(/\D/g, ''); return /^850[67]/.test(g) && !/^850760\d{4}40$/.test(g); };
export type ModelSlots = { model: string; slots: Record<Slot, SlotCell> };
const isSlot = (d: Rec, s: Slot) => s === 'CE' || s === 'UB' ? d.doc_type === s : d.doc_type === 'ET' && (d.label_kind ?? (d.ai_data ? (d.ai_data.label_type === 'koli' ? 'koli' : 'urun') : null)) === s;
/** Okunmuş belge bu modeli kapsıyor mu? */
export const readCovers = (d: Rec, m: string) => d.ai_status === 'okundu' && !!d.ai_data && coversModel(d.doc_type === 'ET' ? d.ai_data.model : d.ai_data.models_covered, m);
/** Bir fotoğrafta birden çok etiket olabilir (alet + akü + şarj aleti): ana etiketin dışında kalanlar. */
export const extraLabels = (d: Rec): Rec[] => d.doc_type === 'ET' && d.ai_status === 'okundu' && Array.isArray(d.ai_data?.labels) ? (d.ai_data.labels as Rec[]).filter(l => l && bare(l.model) && !sameModel(l.model, d.ai_data.model)) : [];
const extraCovers = (d: Rec, s: Slot, m: string) => (s === 'urun' || s === 'koli') && extraLabels(d).some(l => (l.label_type === 'koli' ? 'koli' : 'urun') === s && coversModel(l.model, m));
export const assignedTo = (d: Rec, m: string) => (d.item_models ?? []).some((x: string) => sameModel(x, m));

/** Sertifika gereken her kalem için hangi belge var? Belge, ya o kalem için yüklenmiştir ya da belgede o model yazıyordur. */
/** İmzası görünmeyen declaration imzalı sayılmaz. Fabrika linkinden gelende tarih de okunmuş olmalı. Siz onaylarsanız kabul edilir. */
export const imzaBelirsiz = (d: Rec) => d.doc_type === 'UB' && !d.approved_at && (d.ai_data?.signed === false || (d.source === 'imza_linki' && (!d.ai_data?.issue_date || d.ai_data?.signed !== true)));
export function modelSlots(items: Rec[], docs: Rec[]): ModelSlots[] {
  const live = docs.filter(d => !d.deleted_at); const out: ModelSlots[] = [];
  for (const i of items) {
    if (i.needs_cert === false || !bare(i.model) || out.some(x => sameModel(x.model, i.model))) continue;
    const m = String(i.model);
    const cell = (s: Slot): SlotCell => {
      const list = live.filter(d => (isSlot(d, s) && !imzaBelirsiz(d) && (assignedTo(d, m) || readCovers(d, m))) || extraCovers(d, s, m));
      const wait = (d: Rec) => d.ai_status === 'bekliyor' || d.ai_status === 'okunuyor';
      return { docs: list.map(d => ({ id: d.id, name: d.original_name, status: d.ai_status, mismatch: d.ai_status === 'okundu' && !readCovers(d, m) && !extraCovers(d, s, m) })),
        pending: !list.length && live.some(d => wait(d) && !(d.item_models ?? []).length && (isSlot(d, s) || (d.doc_type === 'ET' && !d.label_kind && (s === 'urun' || s === 'koli')))) };
    };
    const opt = batteryOnly(i.gtip);
    out.push({ model: m, slots: { CE: { ...cell('CE'), opt }, UB: { ...cell('UB'), opt }, urun: cell('urun'), koli: { ...cell('koli'), opt: /^850[67]/.test(String(i.gtip ?? '').replace(/\D/g, '')) } } });   // akü aletin kutusunda gelir, ayrı kolisi olmayabilir
  }
  return out;
}
export const slotMissing = (ms: ModelSlots[], s: Slot) => ms.filter(x => !x.slots[s].docs.length && !x.slots[s].pending && !x.slots[s].opt).map(x => x.model);

/** Dosyada "tamam" sayılan belge türleri. Kalem bazlı istenenlerde her kalemin belgesi olmalı.
 *  Teslim edilmiş ve eski kayıtlarda CE ile etiket için tek belge yeterli sayılır (geriye dönük eksik çıkarılmaz). */
export function haveTypes(f: Rec, items: Rec[], live: Rec[]) {
  const have = new Set(live.map(d => d.doc_type as string)), ms = modelSlots(items, live), eski = f.is_historic || Number(f.status) >= 6;
  if (slotMissing(ms, 'UB').length) have.delete('UB');
  if (!eski && slotMissing(ms, 'CE').length) have.delete('CE');
  if (!eski && (slotMissing(ms, 'urun').length || slotMissing(ms, 'koli').length)) have.delete('ET');
  return have;
}

/** Aynı ürün mü? Açıklamadan modelin kendisi ve noktalama çıkarılır. */
export const descKey = (desc: unknown, model?: unknown) => { let t = ' ' + String(desc ?? '').toLocaleLowerCase('tr') + ' '; const m = String(model ?? '').trim().toLocaleLowerCase('tr'); if (m) t = t.split(m).join(' '); return t.replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); };
/** Benzer ürün mü? Rakam geçen kelimeler (18V, 52cc) yok sayılır; tek başına kod vermez, yalnızca öneri için kullanılır. */
export const similarKey = (desc: unknown, model?: unknown) => { const w = descKey(desc, model).split(' ').filter(x => x && !/\d/.test(x)); return w.some(x => x.length >= 4) ? w.join(' ') : ''; };
