import ActionForm from '@/components/ActionForm';
import { saveProduct } from './actions';
export default function ProductForm({ p = {}, suppliers }: { p?: Record<string, string | number | null>; suppliers: { id: string; short_name: string }[] }) {
  const f = (k: string, l: string, o: { req?: boolean; full?: boolean; type?: string; step?: string } = {}) =>
    <div className={o.full ? 'full' : ''}><label htmlFor={k}>{l}{o.req ? ' *' : ''}</label><input id={k} name={k} className="fi" type={o.type || 'text'} step={o.step} defaultValue={p[k] == null ? '' : String(p[k])} required={o.req} /></div>;
  return (<ActionForm action={saveProduct} submit="Kaydet">
    <input type="hidden" name="id" value={String(p.id ?? '')} />
    <div className="form-grid">
      {f('model', 'Model', { req: true })}
      <div><label htmlFor="supplier_id">Tedarikçi</label><select id="supplier_id" name="supplier_id" className="fi" defaultValue={String(p.supplier_id ?? '')}><option value="">—</option>{suppliers.map(s => <option key={s.id} value={s.id}>{s.short_name}</option>)}</select></div>
      {f('gtip', 'GTİP')}
      {f('description', 'Açıklama', { req: true, full: true })}
      {f('unit_weight_kg', 'Birim brüt ağırlık (kg)', { type: 'number', step: '0.001' })}{f('units_per_carton', 'Koli içi adet', { type: 'number', step: '1' })}
      <div className="full"><label htmlFor="notes">Notlar</label><textarea id="notes" name="notes" className="fi" defaultValue={String(p.notes ?? '')} /></div>
    </div>
    <p className="note">GTİP sınıflandırmasını gümrük müşavirinizle teyit ederek girin.</p>
  </ActionForm>);
}
