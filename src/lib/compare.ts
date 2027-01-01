// Belge karşılaştırma motoru (Aşama 6). Yapay zekâ yalnızca okur; karşılaştırmayı bu sabit kurallar yapar.
import { containerValid, konteynerler, num } from './domain';

type AnyRec = Record<string, any>;
export type Check = { key: string; group: string; label: string; values: Record<string, string>; status: 'ok' | 'bad' | 'eksik'; note?: string };
const COLS = ['SİSTEM', 'PI', 'CI', 'PL', 'BL'] as const;

// Tedarikçiler bazen modelin başına alıcı markasını ekler (MSY8520 = 8520); eşleştirmede bu önek yok sayılır.
const normModel = (m: unknown) => String(m ?? '').toUpperCase().replace(/[\s_]/g, '').replace(/[–—]/g, '-').replace(/^MSY-?(?=[0-9A-Z])/, '');
const normPort = (p: unknown) => String(p ?? '').toLowerCase().replace(/,?\s*(china|türkiye|turkey|turkiye|port|pr\.?c\.?)\b/g, '').replace(/[^a-zçğıöşü]/g, '');
const normText = (t: unknown) => String(t ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const fmt = (n: number, d = 0) => n.toLocaleString('tr-TR', { minimumFractionDigits: Number.isInteger(n) ? 0 : d, maximumFractionDigits: d });
const close = (a: number, b: number, tolPct = 0, tolAbs = 0.01) => Math.abs(a - b) <= Math.max(tolAbs, Math.abs(b) * tolPct / 100);

export function itemsSum(items: AnyRec[] | undefined) {
  return (items ?? []).reduce((s, i) => s + num(i.qty) * num(i.unit_price), 0);
}
function byModel(items: AnyRec[] | undefined) {
  const m = new Map<string, { qty: number; price: number | null }>();
  for (const i of items ?? []) {
    const k = normModel(i.model); if (!k) continue;
    const prev = m.get(k);
    m.set(k, { qty: (prev?.qty ?? 0) + num(i.qty), price: i.unit_price == null ? prev?.price ?? null : num(i.unit_price) });
  }
  return m;
}

export function compareFile(sys: { items: AnyRec[]; container_no?: string | null; pol?: string | null; pod?: string | null; incoterm?: string | null; currency?: string | null }, docs: Record<string, AnyRec | undefined>): Check[] {
  const out: Check[] = [];
  const D: Record<string, AnyRec | undefined> = { 'SİSTEM': { items: sys.items, container_no: sys.container_no, port_of_loading: sys.pol, port_of_discharge: sys.pod, incoterm: sys.incoterm, currency: sys.currency }, PI: docs.PI, CI: docs.CI, PL: docs.PL, BL: docs.BL };
  const present = (c: string) => !!D[c];
  const add = (key: string, group: string, label: string, values: Record<string, string>, bad: boolean, note?: string, eksik = false) =>
    out.push({ key, group, label, values, status: eksik ? 'eksik' : bad ? 'bad' : 'ok', note: bad || eksik ? note : undefined });

  // 1) Kalem bazında miktar ve fiyat
  const maps: Record<string, Map<string, { qty: number; price: number | null }>> = {};
  for (const c of ['SİSTEM', 'PI', 'CI', 'PL']) if (present(c) && Array.isArray(D[c]!.items)) maps[c] = byModel(D[c]!.items);
  const models = new Set<string>(); Object.values(maps).forEach(m => m.forEach((_, k) => models.add(k)));
  for (const m of models) {
    const qv: Record<string, string> = {}, pv: Record<string, string> = {}, qs: number[] = [], ps: number[] = [];
    const missingIn: string[] = [];
    for (const c of Object.keys(maps)) {
      const r = maps[c].get(m);
      if (!r) { qv[c] = 'yok'; missingIn.push(c); continue; }
      qv[c] = fmt(r.qty); qs.push(r.qty);
      if (c !== 'PL' && r.price != null) { pv[c] = '$' + fmt(r.price, 2); ps.push(r.price); }
    }
    const qBad = missingIn.length > 0 || new Set(qs).size > 1;
    add(`adet:${m}`, 'Kalemler', `${m} · adet`, qv, qBad, missingIn.length ? `${m} modeli şu belgelerde yok: ${missingIn.join(', ')}` : `Adetler belgeler arasında farklı (${Object.entries(qv).map(([k, v]) => `${k} ${v}`).join(', ')})`);
    if (ps.length > 1) add(`fiyat:${m}`, 'Kalemler', `${m} · birim fiyat`, pv, ps.some(p => !close(p, ps[0])), `Birim fiyatlar farklı (${Object.entries(pv).map(([k, v]) => `${k} ${v}`).join(', ')})`);
  }

  // Sistemde olup belgede olmayan modelle, belgede olup sistemde olmayan modelin adedi aynıysa büyük olasılıkla ad yanlış yazılmıştır.
  const S = maps['SİSTEM'];
  if (S) for (const c of ['PI', 'CI', 'PL']) { const dm = maps[c]; if (!dm) continue;
    const a = [...S.keys()].filter(m => !dm.has(m)), b = [...dm.keys()].filter(m => !S.has(m));
    for (const x of a) { const y = b.filter(z => dm.get(z)!.qty === S.get(x)!.qty); if (y.length !== 1 || a.filter(z => S.get(z)!.qty === S.get(x)!.qty).length !== 1) continue;
      for (const r of out) if ((r.key === `adet:${x}` || r.key === `adet:${y[0]}`) && r.status === 'bad' && !r.note?.includes('aynı ürün')) r.note = `Sistemde ${x}, belgede (${c}) ${y[0]} yazıyor ve ikisi de ${fmt(S.get(x)!.qty)} adet. Büyük olasılıkla aynı ürün, model adı farklı yazılmış. Doğrusunu belgeden kontrol edip “Ürün kalemleri”nde düzeltin.`; } }

  // 2) Toplam tutar ve aritmetik
  for (const c of ['PI', 'CI']) {
    const d = D[c]; if (!d) continue;
    const calc = itemsSum(d.items), stated = num(d.total_amount);
    if (d.total_amount != null && Array.isArray(d.items) && d.items.length)
      add(`hesap:${c}`, 'Tutarlar', `${c} · kalemler toplamı = belge toplamı`, { [c]: `$${fmt(stated, 2)} (hesap: $${fmt(calc, 2)})` }, !close(stated, calc, 0, 0.5), `${c} üzerindeki toplam ($${fmt(stated, 2)}) kalemlerin adet × fiyat toplamı ($${fmt(calc, 2)}) ile tutmuyor.`);
  }
  const totals: Record<string, string> = {}; const tv: number[] = [];
  const sysTotal = itemsSum(sys.items); if (sys.items.length) { totals['SİSTEM'] = '$' + fmt(sysTotal, 2); tv.push(sysTotal); }
  for (const c of ['PI', 'CI']) if (D[c]?.total_amount != null) { totals[c] = '$' + fmt(num(D[c]!.total_amount), 2); tv.push(num(D[c]!.total_amount)); }
  if (tv.length > 1) add('toplam', 'Tutarlar', 'Toplam tutar', totals, tv.some(v => !close(v, tv[0], 0, 0.5)), 'Toplam tutarlar belgeler arasında farklı.');
  const cur: Record<string, string> = {}; for (const c of ['SİSTEM', 'PI', 'CI']) if (D[c]?.currency) cur[c] = String(D[c]!.currency).toUpperCase();
  if (Object.keys(cur).length > 1) add('para', 'Tutarlar', 'Para birimi', cur, new Set(Object.values(cur)).size > 1, 'Para birimi belgeler arasında farklı.');

  // 3) Ağırlık, koli, konteyner
  const wv: Record<string, string> = {}, ws: number[] = [];
  for (const c of ['PL', 'BL']) if (D[c]?.gross_weight_kg != null) { wv[c] = fmt(num(D[c]!.gross_weight_kg), 1) + ' kg'; ws.push(num(D[c]!.gross_weight_kg)); }
  if (ws.length === 2) add('brut', 'Sevkiyat', 'Brüt ağırlık', wv, !close(ws[0], ws[1], 0.5, 1), `Packing List ile B/L arasında ${fmt(Math.abs(ws[0] - ws[1]), 1)} kg fark var.`);
  const kv: Record<string, string> = {}, ks: number[] = [];
  for (const c of ['PL', 'BL']) if (D[c]?.packages != null) { kv[c] = fmt(num(D[c]!.packages)) + ' koli'; ks.push(num(D[c]!.packages)); }
  if (ks.length === 2) add('koli', 'Sevkiyat', 'Koli sayısı', kv, ks[0] !== ks[1], `Packing List ${fmt(ks[0])}, B/L ${fmt(ks[1])} koli: ${fmt(Math.abs(ks[0] - ks[1]))} koli fark.`);
  const cv: Record<string, string> = {}; const cs: string[] = [];
  for (const c of ['SİSTEM', 'CI', 'PL', 'BL']) if (D[c]?.container_no) { const k = konteynerler(D[c]!.container_no).sort(), v = k.length ? k.join(', ') : normText(D[c]!.container_no); cv[c] = v; cs.push(v); }
  if (cs.length > 1) add('konteyner', 'Sevkiyat', 'Konteyner no', cv, new Set(cs).size > 1, 'Konteyner numarası belgeler arasında farklı.');
  for (const v of new Set(cs.flatMap(x => x.split(', ')))) { const ok = containerValid(v); if (ok === false) add(`kontrolhanesi:${v}`, 'Sevkiyat', `Konteyner no kontrol hanesi (${v})`, { '': v }, true, `${v} numarasının son hanesi (kontrol hanesi) ISO 6346’ya göre hatalı; numara yanlış yazılmış olabilir.`); }
  const sv: Record<string, string> = {}; const ss: string[] = [];
  for (const c of ['CI', 'PL', 'BL']) if (D[c]?.seal_no) { const v = String(D[c]!.seal_no).split(/[,;/\s]+/).map(normText).filter(Boolean).sort().join(', '); sv[c] = v; ss.push(v); }
  if (ss.length > 1) add('muhur', 'Sevkiyat', 'Mühür no', sv, new Set(ss).size > 1, 'Mühür numarası belgeler arasında farklı.');
  for (const [k, lbl] of [['port_of_loading', 'Yükleme limanı'], ['port_of_discharge', 'Varış limanı']] as const) {
    const v: Record<string, string> = {}; const n: string[] = [];
    for (const c of COLS) if (D[c]?.[k]) { v[c] = String(D[c]![k]); n.push(normPort(D[c]![k])); }
    if (n.length > 1) add(k, 'Sevkiyat', lbl, v, new Set(n).size > 1, `${lbl} belgeler arasında farklı.`);
  }
  const iv: Record<string, string> = {}; const is: string[] = [];
  for (const c of ['SİSTEM', 'PI', 'CI']) if (D[c]?.incoterm) { const t = String(D[c]!.incoterm).toUpperCase().match(/EXW|FOB|CFR|CIF|DAP|DDP|FCA|CPT|CIP/)?.[0] ?? String(D[c]!.incoterm); iv[c] = String(D[c]!.incoterm); is.push(t); }
  if (is.length > 1) add('incoterm', 'Sevkiyat', 'Teslim şekli', iv, new Set(is).size > 1, 'Teslim şekli (Incoterm) farklı.');
  // 4) Konşimentodaki HS kodları ↔ kalemlerin GTİP'i. Yalnızca ilk 6 hane dünyada ortaktır; sonrası ülkeye göre değişir.
  if (docs.BL) {
    const hs6 = (x: unknown) => String(x ?? '').replace(/\D/g, '').slice(0, 6), dot = (c: string) => c.length > 4 ? `${c.slice(0, 4)}.${c.slice(4)}` : c;
    const bl = blHs(docs.BL), ours = new Map<string, string[]>();
    for (const i of sys.items) { const c = hs6(i.gtip); if (c.length === 6) ours.set(c, [...(ours.get(c) ?? []), String(i.model)]); }
    const same = (a: string, b: string) => { const n = Math.min(a.length, b.length); return a.slice(0, n) === b.slice(0, n); }, blT = bl.map(dot).join(', ') || 'yazmıyor';
    if (!bl.length) add('gtip:bl', 'GTİP', 'Konşimentodaki GTİP', { 'SİSTEM': [...ours.keys()].map(dot).join(', ') || '—', BL: 'yok' }, false, Array.isArray(docs.BL.hs_codes) ? 'Konşimentoda GTİP (HS kodu) yazmıyor; karşılaştırılamadı.' : 'Konşimento bu kontrol eklenmeden önce okunmuş. Belgenin sayfasından “Yeniden oku”ya basın.', true);
    else {
      for (const c of bl) { const m = [...ours].filter(([k]) => same(k, c)); if (!m.length) { const yakin = [...ours.keys()].filter(k => k.slice(0, 4) === c.slice(0, 4));
        add(`gtip:bl:${c}`, 'GTİP', `Konşimentodaki ${dot(c)}`, { 'SİSTEM': [...ours.keys()].map(dot).join(', ') || '—', BL: dot(c) }, true, `Konşimentoda yazan ${dot(c)} kodu dosyadaki hiçbir kalemde yok${yakin.length ? ` (en yakını ${yakin.map(dot).join(', ')})` : ''}. Kalemin GTİP’i veya konşimento yanlış olabilir; gümrük beyannamesinden önce müşavirinize sorun.`); } }
      for (const [c, ms] of ours) { const v = bl.some(b => same(c, b)); add(`gtip:sis:${c}`, 'GTİP', `${ms.join(', ')} · ${dot(c)}`, { 'SİSTEM': dot(c), BL: v ? dot(c) : blT }, false, `${dot(c)} konşimentoda yazmıyor (${ms.join(', ')}). Konşimentoya bazen yalnızca ana ürünün kodu yazılır; müşaviriniz eksik bulursa düzeltme isteyin.`, !v); }
    }
  }
  return out;
}
/** Konşimentoda yazan HS kodları (ilk 6 hane, tekrarsız). Eski okumalarda mal tanımının içinden aranır. */
export function blHs(d: AnyRec): string[] {
  const l: string[] = Array.isArray(d.hs_codes) ? d.hs_codes.map(String) : [];
  if (!l.length) for (const m of String(d.description_of_goods ?? '').matchAll(/(?:H\.?\s?S\.?|HTS|GT[İI]P)(?:\s*(?:CODE|NO|KODU))?S?\s*[:.#]?\s*((?:\d{4}[\d. ]*[,;/&\s]*)+)/gi)) l.push(...m[1].split(/[,;/&\n]+|\s{1,}(?=\d{4})/));
  return [...new Set(l.map(x => x.replace(/\D/g, '')).filter(x => x.length >= 4 && x.length <= 14).map(x => x.slice(0, 6)))];
}

/** Dekont tutarlarının ödeme planıyla uyumu (banka kesintisi için %1 tolerans). */
export function comparePayments(plan: AnyRec[], docs: Record<string, AnyRec | undefined>): Check[] {
  const out: Check[] = [];
  for (const [code, kind, lbl] of [['KD', 'kapora', 'Kapora dekontu'], ['BD', 'bakiye', 'Bakiye dekontu']] as const) {
    const d = docs[code], p = plan.find(x => x.kind === kind);
    if (!d || !p || d.amount == null) continue;
    const a = num(d.amount), b = num(p.amount);
    out.push({ key: `dekont:${code}`, group: 'Ödemeler', label: `${lbl} tutarı`, values: { Plan: '$' + fmt(b, 2), Dekont: '$' + fmt(a, 2) + (d.currency ? ' ' + d.currency : '') },
      ...(close(a, b, 1, 1) && (!d.currency || String(d.currency).toUpperCase() === 'USD') ? { status: 'ok' as const } : { status: 'bad' as const, note: `Dekontta ${fmt(a, 2)} ${d.currency ?? ''}, planda $${fmt(b, 2)} görünüyor.` }) });
  }
  return out;
}
