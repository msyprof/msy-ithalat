'use client';
import { useState } from 'react';
import ActionForm from '@/components/ActionForm';
import { saveCosts } from '@/app/(app)/maliyet/actions';
import { landedCost, fmtUsd, fmtTry, fmtNum, COST_CATS, costCat, type CostInput, type CostItem } from '@/lib/domain';
import { parseNum } from '@/lib/num';

type Row = { cat: string; desc: string; amount: string; cur: 'USD' | 'TRY'; include: boolean };
// İlk açılışta hazır gelen satırlar (boş bırakılanlar kaydedilmez)
const STARTER = ['navlun', 'vergi', 'kdv', 'tse', 'musavir', 'antrepo', 'liman', 'nakliye'];
const blank = (k: string): Row => { const c = costCat(k); return { cat: c.k, desc: '', amount: '', cur: c.cur, include: c.include }; };
const fmtIn = (n: number) => n ? n.toLocaleString('tr-TR', { maximumFractionDigits: 2 }) : '';

export default function CostForm({ no, items, init, isFinal, saved }: { no: string; items: CostItem[]; init: CostInput; isFinal: boolean; saved: boolean }) {
  const [rows, setRows] = useState<Row[]>(init.lines.length ? init.lines.map(l => ({ ...l, amount: fmtIn(l.amount) })) : STARTER.map(blank));
  const [fx, setFx] = useState(init.fx_rate ? String(init.fx_rate).replace('.', ',') : '');
  const [alloc, setAlloc] = useState<string>(init.alloc_method);
  const [add, setAdd] = useState('tse');
  const amt = (s: string) => { const x = parseNum(s, { money: true }); return x && Number.isFinite(x) ? x : 0; };
  const c: CostInput = { fx_rate: parseNum(fx) || 0, alloc_method: alloc as CostInput['alloc_method'], lines: rows.map(r => ({ ...r, amount: amt(r.amount) })) };
  const r = landedCost(items, c);
  const set = (i: number, p: Partial<Row>) => setRows(rows.map((x, k) => k === i ? { ...x, ...p } : x));
  return (<ActionForm action={saveCosts} submit="Maliyeti kaydet">
    <input type="hidden" name="no" value={no} />
    <input type="hidden" name="lines" value={JSON.stringify(rows)} />
    <div className="scroll"><table className="t cost-lines"><thead><tr><th>Masraf</th><th>Açıklama (isteğe bağlı)</th><th className="n">Tutar</th><th>Para birimi</th><th title="Maliyete dahil">Dahil</th><th></th></tr></thead><tbody>
      {rows.map((x, i) => <tr key={i}>
        <td><select className="fi" aria-label="Masraf türü" value={x.cat} onChange={e => { const k = costCat(e.target.value); set(i, { cat: k.k, cur: x.amount ? x.cur : k.cur, include: k.include }); }}>{COST_CATS.map(k => <option key={k.k} value={k.k}>{k.label}</option>)}</select></td>
        <td><input className="fi" aria-label="Açıklama" value={x.desc} maxLength={120} placeholder="ör. fatura no, firma" onChange={e => set(i, { desc: e.target.value })} /></td>
        <td><input className="fi" aria-label={costCat(x.cat).label + ' tutarı'} inputMode="decimal" style={{ textAlign: 'right', minWidth: 110 }} value={x.amount} placeholder="0" onChange={e => set(i, { amount: e.target.value })} /></td>
        <td><select className="fi" aria-label="Para birimi" value={x.cur} onChange={e => set(i, { cur: e.target.value as Row['cur'] })}><option value="TRY">TL</option><option value="USD">USD</option></select></td>
        <td style={{ textAlign: 'center' }}><input type="checkbox" aria-label="Maliyete dahil" checked={x.include} onChange={e => set(i, { include: e.target.checked })} /></td>
        <td><button type="button" className="btn" aria-label="Satırı sil" onClick={() => setRows(rows.filter((_, k) => k !== i))}>Sil</button></td></tr>)}
      {!rows.length && <tr><td colSpan={6} className="muted sml">Henüz masraf yok. Aşağıdan ekleyin.</td></tr>}
    </tbody></table></div>
    <div className="fl" style={{ marginTop: 10, gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <select className="fi" style={{ width: 'auto' }} aria-label="Eklenecek masraf" value={add} onChange={e => setAdd(e.target.value)}>{COST_CATS.map(k => <option key={k.k} value={k.k}>{k.label}</option>)}</select>
      <button type="button" className="btn" onClick={() => setRows([...rows, blank(add)])}>+ Masraf ekle</button>
      <span className="sml muted">Aynı türden birden çok satır ekleyebilirsiniz (ör. iki ayrı antrepo faturası).</span>
    </div>
    <div className="form-grid" style={{ marginTop: 14, gridTemplateColumns: 'repeat(4,minmax(0,1fr))' }}>
      <div><label htmlFor="fx_rate">Kur (1 USD = ? TL)</label><input id="fx_rate" name="fx_rate" className="fi" inputMode="decimal" placeholder="ör. 34,55" value={fx} onChange={e => setFx(e.target.value)} /></div>
    </div>
    <div className="fl" style={{ marginTop: 14 }}>
      <span className="sml muted">Ek masrafları ürünlere dağıtma yöntemi:</span>
      <div className="seg" role="group">{[['deger', 'Değere göre'], ['agirlik', 'Ağırlığa göre'], ['adet', 'Adede göre']].map(([k, l]) =>
        <button type="button" key={k} className={alloc === k ? 'on' : ''} onClick={() => setAlloc(k)}>{l}</button>)}</div>
      <input type="hidden" name="alloc_method" value={alloc} />
      <label className="sml" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" name="is_final" value="1" defaultChecked={isFinal} /> Kesinleşti (tahmini değil)</label>
    </div>
    {r.missingFx && <div className="amsg e">TL masrafları dolara çevirmek için kuru girin.</div>}
    {r.noWeight && <div className="amsg e">Ağırlığı girilmemiş kalem: {r.noWeightModels.join(', ')}. Bu kalemlere masraf payı düşmez. Ağırlığı Ürün kalemleri sekmesinden veya ürün kartından girin.</div>}
    <div className="kpis" style={{ marginTop: 14 }}>
      <div className="kpi"><span>Mal bedeli (FOB)</span><b>{fmtUsd(r.fob, 2)}</b></div>
      <div className="kpi"><span>Ek masraflar</span><b>{fmtUsd(r.extra, 2)}</b><small>{fmtUsd(r.usdExtra, 2)} + {fmtTry(r.tryExtra)}</small></div>
      <div className="kpi r"><span>Toplam geliş maliyeti</span><b>{fmtUsd(r.total, 2)}</b><small>{c.fx_rate ? fmtTry(r.total * c.fx_rate) : ''}</small></div>
      <div className="kpi"><span>Maliyete etkisi</span><b>+%{fmtNum(r.pct, 1)}</b><small>mal bedeline göre</small></div>
    </div>
    {(r.excludedTry > 0 || r.excludedUsd > 0) && <p className="sml muted" style={{ marginTop: 8 }}>Maliyete dahil edilmeyen (ör. KDV): {r.excludedTry ? fmtTry(r.excludedTry) : ''} {r.excludedUsd ? fmtUsd(r.excludedUsd, 2) : ''}</p>}
    <div className="scroll"><table className="t"><thead><tr><th>Model</th><th className="n">Adet</th><th className="n">FOB birim</th><th className="n">Pay edilen masraf / adet</th><th className="n">Geliş maliyeti / adet</th><th className="n">TL karşılığı</th></tr></thead><tbody>
      {r.rows.map(x => <tr key={x.model}><td><b>{x.model}</b></td><td className="n">{fmtNum(x.qty)}</td><td className="n">{fmtUsd(x.unit_price, 2)}</td><td className="n">{fmtUsd(x.share, 2)}</td><td className="n"><b>{fmtUsd(x.unit, 2)}</b></td><td className="n">{c.fx_rate ? fmtTry(x.unitTry) : '—'}</td></tr>)}
    </tbody></table></div>
    <p className="note">Tutarları faturadaki gibi yazabilirsiniz: 13.500,50 veya 13500,5. Boş bırakılan satırlar kaydedilmez. İthalat KDV'si genellikle indirilebildiği için "Maliyete dahil" kutusu boş gelir; muhasebecinizle teyit edin. Kur, TL ödemelerin yapıldığı günün kuru olmalıdır.</p>
  </ActionForm>);
}
