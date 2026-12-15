'use client';
import { useState } from 'react';
import ActionForm from '@/components/ActionForm';
import { saveCosts } from '@/app/(app)/maliyet/actions';
import { landedCost, fmtUsd, fmtTry, fmtNum, type CostInput, type CostItem } from '@/lib/domain';

const FIELDS: [keyof CostInput, string][] = [['freight_usd', 'Navlun (USD)'], ['insurance_usd', 'Sigorta (USD)'], ['bank_usd', 'Banka masrafı (USD)'], ['fx_rate', 'Kur (USD/TL)'],
  ['duty_try', 'Gümrük vergileri (TL)'], ['broker_try', 'Müşavir ücreti (TL)'], ['transport_try', 'Yurt içi nakliye (TL)'], ['other_try', 'Ardiye ve diğer (TL)']];

export default function CostForm({ no, items, init, isFinal }: { no: string; items: CostItem[]; init: CostInput; isFinal: boolean }) {
  const [v, setV] = useState<Record<string, string>>(Object.fromEntries(Object.entries(init).map(([k, x]) => [k, String(x ?? '')])));
  const c = { ...Object.fromEntries(FIELDS.map(([k]) => [k, Number(String(v[k] ?? '').replace(',', '.')) || 0])), alloc_method: v.alloc_method as CostInput['alloc_method'] } as CostInput;
  const r = landedCost(items, c);
  return (<ActionForm action={saveCosts} submit="Maliyeti kaydet">
    <input type="hidden" name="no" value={no} />
    <div className="form-grid" style={{ gridTemplateColumns: 'repeat(4,minmax(0,1fr))' }}>
      {FIELDS.map(([k, l]) => <div key={k}><label htmlFor={k}>{l}</label><input id={k} name={k} className="fi" inputMode="decimal" value={v[k]} onChange={e => setV({ ...v, [k]: e.target.value })} /></div>)}
    </div>
    <div className="fl" style={{ marginTop: 14 }}>
      <span className="sml muted">Ek masrafları ürünlere dağıtma yöntemi:</span>
      <div className="seg" role="group">{[['deger', 'Değere göre'], ['agirlik', 'Ağırlığa göre'], ['adet', 'Adede göre']].map(([k, l]) =>
        <button type="button" key={k} className={v.alloc_method === k ? 'on' : ''} onClick={() => setV({ ...v, alloc_method: k })}>{l}</button>)}</div>
      <input type="hidden" name="alloc_method" value={v.alloc_method} />
      <label className="sml" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" name="is_final" value="1" defaultChecked={isFinal} /> Kesinleşti (tahmini değil)</label>
    </div>
    {r.missingFx && <div className="amsg e">TL masrafları dolara çevirmek için kuru girin.</div>}
    <div className="kpis" style={{ marginTop: 14 }}>
      <div className="kpi"><span>Mal bedeli (FOB)</span><b>{fmtUsd(r.fob, 2)}</b></div>
      <div className="kpi"><span>Ek masraflar</span><b>{fmtUsd(r.extra, 2)}</b><small>{fmtTry(r.tryExtra)} TL kalemler dahil</small></div>
      <div className="kpi r"><span>Toplam geliş maliyeti</span><b>{fmtUsd(r.total, 2)}</b><small>{c.fx_rate ? fmtTry(r.total * c.fx_rate) : ''}</small></div>
      <div className="kpi"><span>Maliyete etkisi</span><b>+%{fmtNum(r.pct, 1)}</b><small>mal bedeline göre</small></div>
    </div>
    <div className="scroll"><table className="t"><thead><tr><th>Model</th><th className="n">Adet</th><th className="n">FOB birim</th><th className="n">Pay edilen masraf / adet</th><th className="n">Geliş maliyeti / adet</th><th className="n">TL karşılığı</th></tr></thead><tbody>
      {r.rows.map(x => <tr key={x.model}><td><b>{x.model}</b></td><td className="n">{fmtNum(x.qty)}</td><td className="n">{fmtUsd(x.unit_price, 2)}</td><td className="n">{fmtUsd(x.share, 2)}</td><td className="n"><b>{fmtUsd(x.unit, 2)}</b></td><td className="n">{c.fx_rate ? fmtTry(x.unitTry) : '—'}</td></tr>)}
    </tbody></table></div>
    <p className="note">İthalatta ödenen KDV genellikle indirilebildiği için maliyete katılmaz; muhasebecinizle teyit edin. Kur, TL ödemelerin yapıldığı günün kuru olmalıdır.</p>
  </ActionForm>);
}
