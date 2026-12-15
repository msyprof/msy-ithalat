import { CONTAINER_TYPES, INCOTERMS } from '@/lib/domain';
type V = Record<string, any>;
export default function ShipmentFields({ v = {}, sups, withSupplier }: { v?: V; sups?: { id: string; short_name: string }[]; withSupplier?: boolean }) {
  const f = (k: string, l: string, o: { type?: string; full?: boolean; req?: boolean; ph?: string } = {}) =>
    <div className={o.full ? 'full' : ''}><label htmlFor={k}>{l}{o.req ? ' *' : ''}</label><input id={k} name={k} className="fi" type={o.type || 'text'} defaultValue={v[k] ?? ''} required={o.req} placeholder={o.ph} /></div>;
  return (<div className="form-grid">
    {withSupplier && <div><label htmlFor="supplier_id">Tedarikçi *</label><select id="supplier_id" name="supplier_id" className="fi" required defaultValue={v.supplier_id ?? ''}><option value="">Seçin</option>{sups!.map(s => <option key={s.id} value={s.id}>{s.short_name}</option>)}</select></div>}
    {f('title', 'Konu / ürün grubu', { req: true, full: !withSupplier, ph: 'Örn. Akülü matkap' })}
    {f('pi_no', 'Proforma no')}{f('pi_date', 'Proforma tarihi', { type: 'date' })}
    <div><label htmlFor="deposit_pct">Kapora oranı (%)</label><input id="deposit_pct" name="deposit_pct" className="fi" type="number" min="0" max="100" step="1" defaultValue={v.deposit_pct ? Number(v.deposit_pct) : 30} /></div>
    <div><label htmlFor="container_type">Konteyner tipi</label><select id="container_type" name="container_type" className="fi" defaultValue={v.container_type ?? ''}><option value="">—</option>{CONTAINER_TYPES.map(c => <option key={c}>{c}</option>)}</select></div>
    {!withSupplier && f('container_no', 'Konteyner no', { ph: 'MSKU1234565' })}{!withSupplier && f('seal_no', 'Mühür no')}{!withSupplier && f('vessel', 'Gemi / sefer')}
    {f('pol', 'Yükleme limanı', { ph: 'Ningbo' })}{f('pod', 'Varış limanı', { ph: 'Mersin' })}
    <div><label htmlFor="incoterm">Teslim şekli</label><select id="incoterm" name="incoterm" className="fi" defaultValue={v.incoterm ?? 'FOB'}>{INCOTERMS.map(c => <option key={c}>{c}</option>)}</select></div>
    {f('etd', 'Tahmini yükleme (ETD)', { type: 'date' })}{f('eta', 'Tahmini varış (ETA)', { type: 'date' })}
    <div className="full"><label htmlFor="notes">Notlar</label><textarea id="notes" name="notes" className="fi" defaultValue={v.notes ?? ''} /></div>
  </div>);
}
