'use client';
import { useState } from 'react';
import { fmtUsd, fmtNum } from '@/lib/domain';
import { parseNum } from '@/lib/num';

export type ItemRow = { model: string; description: string; qty: string; unit_price: string; gtip: string; unit_weight_kg: string; needs_cert?: boolean };
type Prod = { model: string; description: string; gtip: string | null; unit_weight_kg: string | null };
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
  const total = rows.reduce((s, r) => s + n(r.qty) * n(r.unit_price), 0);
  const kg = rows.reduce((s, r) => s + n(r.qty) * n(r.unit_weight_kg), 0);
  return (<div>
    <input type="hidden" name="items" value={JSON.stringify(rows.filter(r => r.model.trim()))} />
    <datalist id="models">{products.map(p => <option key={p.model} value={p.model}>{p.description}</option>)}</datalist>
    <div className="scroll"><table className="t"><thead><tr><th>Model</th><th>Açıklama</th><th className="n">Adet</th><th className="n">Birim fiyat (USD)</th><th>GTİP</th><th className="n">Birim kg</th><th title="CE / test raporu ve etiket kontrolü bu kalem için yapılsın mı? Yedek parça ve aksesuarlarda işareti kaldırın.">Sertifika</th><th className="n">Tutar</th><th></th></tr></thead><tbody>
      {rows.map((r, i) => <tr key={i}>
        <td><input className="fi" style={{ width: 150 }} list="models" value={r.model} onChange={e => set(i, 'model', e.target.value)} aria-label="Model" /></td>
        <td><input className="fi" style={{ width: 220 }} value={r.description} onChange={e => set(i, 'description', e.target.value)} aria-label="Açıklama" /></td>
        <td><input className="fi" style={{ width: 90 }} inputMode="numeric" value={r.qty} onChange={e => set(i, 'qty', e.target.value)} aria-label="Adet" /></td>
        <td><input className="fi" style={{ width: 100 }} inputMode="decimal" value={r.unit_price} onChange={e => set(i, 'unit_price', e.target.value)} aria-label="Birim fiyat" /></td>
        <td><input className="fi" style={{ width: 150 }} value={r.gtip} onChange={e => set(i, 'gtip', e.target.value)} aria-label="GTİP" /></td>
        <td><input className="fi" style={{ width: 80 }} inputMode="decimal" value={r.unit_weight_kg} onChange={e => set(i, 'unit_weight_kg', e.target.value)} aria-label="Birim kg" /></td>
        <td style={{ textAlign: 'center' }}><input type="checkbox" checked={r.needs_cert !== false} onChange={e => set(i, 'needs_cert', e.target.checked)} aria-label={`${r.model || 'Kalem'}: sertifika ve etiket kontrolü gerekli`} /></td>
        <td className="n">{fmtUsd(n(r.qty) * n(r.unit_price), 2)}</td>
        <td><button type="button" className="btn sm" onClick={() => setRows(x => x.length > 1 ? x.filter((_, j) => j !== i) : [{ ...blank }])} aria-label="Satırı sil">✕</button></td>
      </tr>)}
      <tr><td colSpan={2}><button type="button" className="btn sm" onClick={() => setRows(x => [...x, { ...blank }])}>+ Satır ekle</button></td>
        <td className="n"><b>{fmtNum(rows.reduce((s, r) => s + n(r.qty), 0))}</b></td><td></td><td></td><td className="n"><b>{fmtNum(kg)} kg</b></td><td></td><td className="n"><b>{fmtUsd(total, 2)}</b></td><td></td></tr>
    </tbody></table></div>
  </div>);
}
