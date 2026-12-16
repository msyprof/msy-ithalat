'use client';
import { Fragment, useState } from 'react';
import GtipPanel, { RESULT_PILL } from '@/components/GtipPanel';
import { fmtUsd, fmtNum } from '@/lib/domain';
import { parseNum } from '@/lib/num';

export type ItemRow = { model: string; description: string; qty: string; unit_price: string; gtip: string; unit_weight_kg: string; needs_cert?: boolean };
type Prod = { model: string; description: string; gtip: string | null; unit_weight_kg: string | null; brand?: string | null; specs?: string | null; gtip_ok?: boolean };
const dg = (x: unknown) => String(x ?? '').replace(/\D/g, '');
const blank: ItemRow = { model: '', description: '', qty: '', unit_price: '', gtip: '', unit_weight_kg: '', needs_cert: true };
// Açıklamada yedek parça / aksesuar geçiyorsa sertifika kontrolü varsayılan olarak kapalı gelir (elle değiştirilebilir).
const looksSpare = (t: string) => /spare|parts?\b|yedek|par[çc]a|accessor|aksesuar/i.test(t);
const n = (v: string) => parseNum(v) || 0;

export default function ItemsEditor({ initial, products }: { initial?: ItemRow[]; products: Prod[] }) {
  const [rows, setRows] = useState<ItemRow[]>(initial?.length ? initial : [{ ...blank }]);
  const set = (i: number, k: keyof ItemRow, v: string | boolean) => setRows(r => r.map((x, j) => {
    if (j !== i) return x;
    const y = { ...x, [k]: v } as ItemRow;
    if (k === 'description' && typeof v === 'string' && x.needs_cert !== false && looksSpare(v) && !looksSpare(x.description)) y.needs_cert = false;
    if (k === 'model') { const p = products.find(p => p.model.toLowerCase() === String(v).trim().toLowerCase()); if (p) { y.description ||= p.description; y.gtip ||= p.gtip ?? ''; y.unit_weight_kg ||= p.unit_weight_kg ?? ''; } }
    return y;
  }));
  // GTİP kontrolü: satır başına durum. Model ve açıklama girilince kontrol kendiliğinden başlar.
  const [gt, setGt] = useState<Record<number, { open: boolean; sig: string; res?: string; auto?: boolean; k?: number }>>({});
  const sig = (r: ItemRow) => `${r.model.trim().toLowerCase()}|${r.description.trim().toLowerCase()}|${dg(r.gtip)}`;
  const prodOf = (r: ItemRow) => products.find(p => p.model.toLowerCase() === r.model.trim().toLowerCase());
  const status = (r: ItemRow, i: number): string | null => {
    const g = gt[i]; if (g?.res && g.sig === sig(r)) return g.res;
    const p = prodOf(r); if (p?.gtip_ok && dg(p.gtip) && dg(p.gtip) === dg(r.gtip)) return 'onayli';
    return null;
  };
  const autoCheck = (i: number) => { const r = rows[i]; if (!r || !r.model.trim() || !r.description.trim() || status(r, i) === 'onayli') return; const g = gt[i]; if (g && g.sig === sig(r)) return; setGt(x => ({ ...x, [i]: { open: true, sig: sig(r), auto: true, k: (x[i]?.k ?? 0) + 1 } })); };
  const toggle = (i: number) => setGt(x => ({ ...x, [i]: { ...(x[i] ?? { sig: '' }), open: !x[i]?.open, sig: x[i]?.sig ?? '', auto: false } }));
  const total = rows.reduce((s, r) => s + n(r.qty) * n(r.unit_price), 0);
  const kg = rows.reduce((s, r) => s + n(r.qty) * n(r.unit_weight_kg), 0);
  return (<div>
    <input type="hidden" name="items" value={JSON.stringify(rows.filter(r => r.model.trim()))} />
    <datalist id="models">{products.map(p => <option key={p.model} value={p.model}>{p.description}</option>)}</datalist>
    <div className="scroll"><table className="t"><thead><tr><th>Model</th><th>Açıklama</th><th className="n">Adet</th><th className="n">Birim fiyat (USD)</th><th>GTİP</th><th className="n">Birim kg</th><th title="CE / test raporu ve etiket kontrolü bu kalem için yapılsın mı? Yedek parça ve aksesuarlarda işareti kaldırın.">Sertifika</th><th className="n">Tutar</th><th></th></tr></thead><tbody>
      {rows.map((r, i) => <Fragment key={i}><tr>
        <td><input className="fi" style={{ width: 150 }} list="models" value={r.model} onChange={e => set(i, 'model', e.target.value)} aria-label="Model" /></td>
        <td><input className="fi" style={{ width: 220 }} value={r.description} onChange={e => set(i, 'description', e.target.value)} onBlur={() => autoCheck(i)} aria-label="Açıklama" /></td>
        <td><input className="fi" style={{ width: 90 }} inputMode="numeric" value={r.qty} onChange={e => set(i, 'qty', e.target.value)} aria-label="Adet" /></td>
        <td><input className="fi" style={{ width: 100 }} inputMode="decimal" value={r.unit_price} onChange={e => set(i, 'unit_price', e.target.value)} aria-label="Birim fiyat" /></td>
        <td><input className="fi" style={{ width: 150 }} value={r.gtip} onChange={e => set(i, 'gtip', e.target.value)} onBlur={() => autoCheck(i)} aria-label="GTİP" />
          {(() => { const st = status(r, i); const [cls, lbl] = st ? RESULT_PILL[st] : ['n', r.model.trim() ? 'Kontrol edilmedi' : '']; return lbl ? <button type="button" className={`pill ${cls}`} style={{ border: 0, cursor: 'pointer', marginTop: 4, display: 'block' }} onClick={() => toggle(i)} aria-expanded={!!gt[i]?.open}>GTİP: {lbl} {gt[i]?.open ? '▴' : '▾'}</button> : null; })()}</td>
        <td><input className="fi" style={{ width: 80 }} inputMode="decimal" value={r.unit_weight_kg} onChange={e => set(i, 'unit_weight_kg', e.target.value)} aria-label="Birim kg" /></td>
        <td style={{ textAlign: 'center' }}><input type="checkbox" checked={r.needs_cert !== false} onChange={e => set(i, 'needs_cert', e.target.checked)} aria-label={`${r.model || 'Kalem'}: sertifika ve etiket kontrolü gerekli`} /></td>
        <td className="n">{fmtUsd(n(r.qty) * n(r.unit_price), 2)}</td>
        <td><button type="button" className="btn sm" onClick={() => { setGt({}); setRows(x => x.length > 1 ? x.filter((_, j) => j !== i) : [{ ...blank }]); }} aria-label="Satırı sil">✕</button></td>
      </tr>
      {gt[i]?.open && <tr><td colSpan={9} style={{ background: 'var(--bg)' }}>
        <GtipPanel key={gt[i].k ?? 0} model={r.model.trim()} name={r.description.trim()} brand={prodOf(r)?.brand ?? ''} specs={prodOf(r)?.specs ?? ''} userCode={dg(r.gtip)} auto={gt[i].auto}
          onResult={c => setGt(x => ({ ...x, [i]: { ...x[i], open: true, sig: sig(rows[i]), res: c.result } }))}
          onApproved={code => { setRows(rs => rs.map((x, j) => j === i ? { ...x, gtip: code } : x)); setGt(x => ({ ...x, [i]: { ...x[i], open: true, sig: sig({ ...rows[i], gtip: code }), res: 'onayli' } })); }} />
      </td></tr>}</Fragment>)}
      <tr><td colSpan={2}><button type="button" className="btn sm" onClick={() => setRows(x => [...x, { ...blank }])}>+ Satır ekle</button></td>
        <td className="n"><b>{fmtNum(rows.reduce((s, r) => s + n(r.qty), 0))}</b></td><td></td><td></td><td className="n"><b>{fmtNum(kg)} kg</b></td><td></td><td className="n"><b>{fmtUsd(total, 2)}</b></td><td></td></tr>
    </tbody></table></div>
  </div>);
}
