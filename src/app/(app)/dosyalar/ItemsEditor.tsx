'use client';
import { Fragment, useEffect, useRef, useState } from 'react';
import GtipPanel, { RESULT_PILL } from '@/components/GtipPanel';
import { fmtUsd, fmtNum } from '@/lib/domain';
import { parseNum } from '@/lib/num';
import { descKey, similarKey } from '@/lib/models';
import type { GtipCheck } from '@/lib/gtip';

export type ItemRow = { model: string; description: string; qty: string; unit_price: string; gtip: string; unit_weight_kg: string; needs_cert?: boolean };
export type Prod = { model: string; description: string; gtip: string | null; unit_weight_kg: string | null; brand?: string | null; specs?: string | null; gtip_ok?: boolean };
const dg = (x: unknown) => String(x ?? '').replace(/\D/g, '');
type Row = ItemRow & { k: number };
const dotted = (c: string) => { const d = dg(c); return d.length === 12 ? d.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/, '$1.$2.$3.$4.$5') : c; };
const blank: ItemRow = { model: '', description: '', qty: '', unit_price: '', gtip: '', unit_weight_kg: '', needs_cert: true };
// Açıklamada yedek parça / aksesuar geçiyorsa sertifika kontrolü varsayılan olarak kapalı gelir (elle değiştirilebilir).
const looksSpare = (t: string) => /spare|parts?\b|yedek|par[çc]a|accessor|aksesuar/i.test(t);
const n = (v: string) => parseNum(v) || 0;

export default function ItemsEditor({ initial, products, autoAll }: { initial?: ItemRow[]; products: Prod[]; autoAll?: boolean }) {
  // Her satırın kalıcı bir anahtarı var: satır silinince diğerlerinin GTİP sonucu kaybolmaz, yapay zekâ yeniden çalışmaz.
  const [rows, setRows] = useState<Row[]>(() => (initial?.length ? initial : [blank]).map((r, k) => ({ ...r, k })));
  const nextK = useRef(rows.length);
  const set = (id: number, k: keyof ItemRow, v: string | boolean) => setRows(r => r.map(x => {
    if (x.k !== id) return x;
    const y = { ...x, [k]: v } as Row;
    if (k === 'description' && typeof v === 'string' && x.needs_cert !== false && looksSpare(v) && !looksSpare(x.description)) y.needs_cert = false;
    if (k === 'model') { const p = products.find(p => p.model.toLowerCase() === String(v).trim().toLowerCase()); if (p) { y.description ||= p.description; y.gtip ||= p.gtip ?? ''; y.unit_weight_kg ||= p.unit_weight_kg ?? ''; } }
    return y;
  }));
  // GTİP: sırayla (1) onaylı ürün kartı, (2) aynı açıklamalı kalem ya da ürün, (3) benzer ürün önerisi, (4) yapay zekâ.
  type G = { open: boolean; res?: string; code?: string; from?: string; sug?: string; ask?: boolean; key?: string; busy?: boolean };
  const [gt, setGt] = useState<Record<number, G>>({});
  const prodOf = (r: ItemRow) => products.find(p => p.model.toLowerCase() === r.model.trim().toLowerCase());
  const key = (r: ItemRow) => descKey(r.description, r.model);
  const status = (r: Row): string | null => {
    const p = prodOf(r); if (p?.gtip_ok && dg(p.gtip) && dg(p.gtip) === dg(r.gtip)) return 'onayli';
    const g = gt[r.k]; if (!g?.res || g.key !== key(r)) return null;
    if (g.res === 'benzer' || g.res === 'eksik_bilgi' || g.res === 'bekle') return dg(r.gtip) ? null : g.res;
    return dg(r.gtip) === (g.code ?? '') ? g.res : null;
  };
  const autoCheck = (id: number) => {
    const r = rows.find(x => x.k === id); if (!r || !r.model.trim() || !r.description.trim() || status(r)) return;
    const k = key(r), g = gt[id]; if (g?.busy && g.key === k) return;
    const mine = dg(r.gtip), take = (code: string, from: string) => { setRows(rs => rs.map(x => x.k === id ? { ...x, gtip: dotted(code) } : x)); setGt(x => ({ ...x, [id]: { open: false, res: 'ayni', code: dg(code), from, key: k } })); };
    const others = rows.filter(x => x.k !== id && x.model.trim() && key(x) === k);
    const twin = others.find(x => dg(x.gtip).length === 12 && ['onayli', 'ayni', 'bulundu', 'uyumlu'].includes(status(x) ?? ''));
    if (twin && (!mine || mine === dg(twin.gtip))) return take(twin.gtip, twin.model);
    const p = products.find(x => x.gtip_ok && dg(x.gtip).length === 12 && descKey(x.description, x.model) === k);
    if (p && (!mine || mine === dg(p.gtip))) return take(p.gtip!, p.model);
    if (!mine) {
      if (others.some(x => gt[x.k]?.busy && gt[x.k]?.key === k)) return setGt(x => ({ ...x, [id]: { open: false, res: 'bekle', key: k } }));
      const s = similarKey(r.description, r.model);
      const near = s ? [...rows.filter(x => x.k !== id && dg(x.gtip).length === 12 && status(x)).map(x => ({ model: x.model, gtip: x.gtip, d: x.description })), ...products.filter(x => x.gtip_ok && dg(x.gtip).length === 12).map(x => ({ model: x.model, gtip: x.gtip!, d: x.description }))].find(x => similarKey(x.d, x.model) === s) : null;
      if (near) return setGt(x => ({ ...x, [id]: { open: false, res: 'benzer', code: dg(near.gtip), from: near.model, key: k } }));
    }
    ask(id, k);
  };
  const ask = (id: number, k: string) => setGt(x => ({ ...x, [id]: { open: true, ask: true, busy: true, key: k } }));
  const applyCode = (id: number) => { const g = gt[id]; if (!g?.code) return; setRows(rs => rs.map(x => x.k === id ? { ...x, gtip: dotted(g.code!) } : x)); setGt(x => ({ ...x, [id]: { ...g, res: 'ayni' } })); };
  const toggle = (id: number) => setGt(x => ({ ...x, [id]: { ...x[id], open: !x[id]?.open } }));
  /** Kontrol bitti: bulunan kod boş hücreye yazılır, aynı üründen bekleyen satırlara da geçer. */
  const onResult = (id: number, c: GtipCheck) => {
    const r = rowsRef.current.find(x => x.k === id); if (!r) return; const k = key(r);
    const sure = c.result === 'oneri' && !!c.suggested_code && c.alternatives[0]?.code === c.suggested_code && c.alternatives[0]?.fit !== 'dusuk';
    // Kontrol sürerken kod değiştirildiyse yeni kod, bulunan sonuçla karşılaştırılır
    const cur = dg(r.gtip); if (cur && cur !== (c.user_code ?? '')) return setGt(g => { const same = cur === c.suggested_code; return { ...g, [id]: { ...g[id], busy: false, key: k, res: same ? 'uyumlu' : 'uyumsuz', code: cur, sug: c.suggested_code ?? undefined, open: !same } }; });
    const code = c.result === 'uyumlu' ? c.user_code : sure ? c.suggested_code : null;
    const fill = (x: Row) => !!code && !dg(x.gtip) && key(x) === k && (x.k === id || gtRef.current[x.k]?.res === 'bekle');
    const now = rowsRef.current;
    setRows(rs => rs.map(x => fill(x) ? { ...x, gtip: dotted(code!) } : x));
    setGt(g => { const n = { ...g, [id]: { ...g[id], busy: false, key: k, res: sure && !dg(r.gtip) ? 'bulundu' : c.result, code: code && (c.result === 'uyumlu' || !dg(r.gtip)) ? dg(code) : dg(r.gtip), open: !code } as G };
      for (const x of now) if (x.k !== id && g[x.k]?.res === 'bekle' && key(x) === k) n[x.k] = code ? { open: false, res: 'ayni', code: dg(code), from: r.model, key: k } : { open: false, key: k }; return n; });
  };
  const rowsRef = useRef(rows), gtRef = useRef(gt); useEffect(() => { rowsRef.current = rows; gtRef.current = gt; });
  // Proformadan dolan satırlar sırayla kontrol edilir: aynı ürün önce bulunsun ki diğerleri kodu ondan alsın.
  const seen = useRef(new Set<string>());
  useEffect(() => {
    if (!autoAll || rows.some(r => gt[r.k]?.busy)) return;
    const r = rows.find(x => x.model.trim() && x.description.trim() && !status(x) && !seen.current.has(x.k + key(x))); if (!r) return;
    const t = setTimeout(() => { seen.current.add(r.k + key(r)); autoCheck(r.k); }, 60); return () => clearTimeout(t);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  const busy = rows.filter(r => gt[r.k]?.busy).length;
  const total = rows.reduce((s, r) => s + n(r.qty) * n(r.unit_price), 0);
  const kg = rows.reduce((s, r) => s + n(r.qty) * n(r.unit_weight_kg), 0);
  return (<div>
    <input type="hidden" name="items" value={JSON.stringify(rows.filter(r => r.model.trim()).map(({ k: _, ...r }) => r))} />
    <datalist id="models">{products.map(p => <option key={p.model} value={p.model}>{p.description}</option>)}</datalist>
    <div className="scroll"><table className="t"><thead><tr><th>Model</th><th>Açıklama</th><th className="n">Adet</th><th className="n">Birim fiyat (USD)</th><th>GTİP</th><th className="n">Birim kg</th><th title="CE / test raporu ve etiket kontrolü bu kalem için yapılsın mı? Yedek parça ve aksesuarlarda işareti kaldırın.">Sertifika</th><th className="n">Tutar</th><th></th></tr></thead><tbody>
      {rows.map(r => <Fragment key={r.k}><tr>
        <td><input className="fi" style={{ width: 150 }} list="models" value={r.model} onChange={e => set(r.k, 'model', e.target.value)} aria-label="Model" /></td>
        <td><input className="fi" style={{ width: 220 }} value={r.description} onChange={e => set(r.k, 'description', e.target.value)} onBlur={() => autoCheck(r.k)} aria-label="Açıklama" /></td>
        <td><input className="fi" style={{ width: 90 }} inputMode="numeric" value={r.qty} onChange={e => set(r.k, 'qty', e.target.value)} aria-label="Adet" /></td>
        <td><input className="fi" style={{ width: 100 }} inputMode="decimal" value={r.unit_price} onChange={e => set(r.k, 'unit_price', e.target.value)} aria-label="Birim fiyat" /></td>
        <td><input className="fi" style={{ width: 150 }} value={r.gtip} onChange={e => set(r.k, 'gtip', e.target.value)} onBlur={() => autoCheck(r.k)} aria-label="GTİP" />
          {(() => { const st = status(r), g = gt[r.k]; const [cls, lbl] = g?.busy ? ['w', 'Kontrol ediliyor…'] : st ? RESULT_PILL[st] : ['n', r.model.trim() ? 'Kontrol edilmedi' : '']; if (!lbl) return null;
            if (st === 'benzer') return <div className="sml" style={{ marginTop: 4 }}>Benzer ürün {g!.from}: <b className="mono">{dotted(g!.code!)}</b><div style={{ display: 'flex', gap: 6, marginTop: 4 }}><button type="button" className="btn sm p" onClick={() => applyCode(r.k)}>Bunu kullan</button><button type="button" className="btn sm" onClick={() => ask(r.k, key(r))}>Yapay zekâya sor</button></div></div>;
            return <><button type="button" className={`pill ${cls}`} style={{ border: 0, cursor: 'pointer', marginTop: 4, display: 'block' }} onClick={() => toggle(r.k)} aria-expanded={!!g?.open}>GTİP: {lbl} {g?.open ? '▴' : '▾'}</button>{st === 'uyumsuz' && g?.sug && <span className="sml" style={{ color: 'var(--rk)' }}>Yapay zekânın önerdiği: <b className="mono">{dotted(g.sug)}</b></span>}{st === 'ayni' && g?.from && <span className="sml muted">{g.from} ile aynı</span>}</>; })()}</td>
        <td><input className="fi" style={{ width: 80 }} inputMode="decimal" value={r.unit_weight_kg} onChange={e => set(r.k, 'unit_weight_kg', e.target.value)} aria-label="Birim kg" /></td>
        <td style={{ textAlign: 'center' }}><input type="checkbox" checked={r.needs_cert !== false} onChange={e => set(r.k, 'needs_cert', e.target.checked)} aria-label={`${r.model || 'Kalem'}: sertifika ve etiket kontrolü gerekli`} /></td>
        <td className="n">{fmtUsd(n(r.qty) * n(r.unit_price), 2)}</td>
        <td><button type="button" className="btn sm" onClick={() => { setRows(x => x.length > 1 ? x.filter(y => y.k !== r.k) : [{ ...blank, k: nextK.current++ }]); }} aria-label="Satırı sil">✕</button></td>
      </tr>
      {(gt[r.k]?.open || gt[r.k]?.ask) && <tr hidden={!gt[r.k]?.open}><td colSpan={9} style={{ background: 'var(--bg)' }}>
        <GtipPanel key={gt[r.k]?.ask ? 'ai' + gt[r.k]?.key : 'el'} model={r.model.trim()} name={r.description.trim()} brand={prodOf(r)?.brand ?? ''} specs={prodOf(r)?.specs ?? ''} userCode={dg(r.gtip)} auto={!!gt[r.k]?.ask}
          onResult={c => onResult(r.k, c)} onError={() => setGt(x => ({ ...x, [r.k]: { ...x[r.k], busy: false } }))}
          onApproved={code => { setRows(rs => rs.map(x => x.k === r.k ? { ...x, gtip: code } : x)); setGt(x => ({ ...x, [r.k]: { ...x[r.k], open: true, busy: false, key: key(r), code: dg(code), res: 'onayli' } })); }} />
      </td></tr>}</Fragment>)}
      <tr><td colSpan={2}><button type="button" className="btn sm" onClick={() => setRows(x => [...x, { ...blank, k: nextK.current++ }])}>+ Satır ekle</button></td>
        <td className="n"><b>{fmtNum(rows.reduce((s, r) => s + n(r.qty), 0))}</b></td><td></td><td></td><td className="n"><b>{fmtNum(kg)} kg</b></td><td></td><td className="n"><b>{fmtUsd(total, 2)}</b></td><td></td></tr>
    </tbody></table></div>
    <p className="sml muted" style={{ marginBottom: 0 }}>{busy > 0 ? <b style={{ color: 'var(--wk)' }}>{busy} kalemin GTİP kontrolü sürüyor. Bitmeden kaydederseniz bu kalemlerin kodu boş kalır. </b> : null}Kaydettiğinizde kalemler ürün kaydına da eklenir ve tarife cetvelindeki GTİP’ler onaylı sayılır. Aynı ürün sonraki dosyalarda yapay zekâya yeniden sorulmaz.</p>
  </div>);
}
