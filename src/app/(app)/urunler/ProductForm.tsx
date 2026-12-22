import ActionForm from '@/components/ActionForm';
import { saveProduct } from './actions';
import { COMMON_DIRECTIVES, dirKey } from '@/lib/directives';
export default function ProductForm({ p = {}, suppliers }: { p?: Record<string, string | number | string[] | null>; suppliers: { id: string; short_name: string }[] }) {
  const dirs = Array.isArray(p.required_directives) ? p.required_directives : [];
  const has = (k: string) => dirs.some(d => dirKey(d) === dirKey(k));
  const other = dirs.filter(d => !COMMON_DIRECTIVES.some(c => dirKey(c.key) === dirKey(d))).join(', ');
  const f = (k: string, l: string, o: { req?: boolean; full?: boolean; type?: string; step?: string } = {}) =>
    <div className={o.full ? 'full' : ''}><label htmlFor={k}>{l}{o.req ? ' *' : ''}</label><input id={k} name={k} className="fi" type={o.type || 'text'} step={o.step} defaultValue={p[k] == null ? '' : String(p[k])} required={o.req} /></div>;
  return (<ActionForm action={saveProduct} submit="Kaydet">
    <input type="hidden" name="id" value={String(p.id ?? '')} />
    <div className="form-grid">
      {f('model', 'Model', { req: true })}
      <div><label htmlFor="supplier_id">Tedarikçi</label><select id="supplier_id" name="supplier_id" className="fi" defaultValue={String(p.supplier_id ?? '')}><option value="">—</option>{suppliers.map(s => <option key={s.id} value={s.id}>{s.short_name}</option>)}</select></div>
      {f('gtip', 'GTİP (12 hane)')}
      {f('description', 'Açıklama', { req: true, full: true })}
      {f('brand', 'Marka')}
      <div className="full"><label htmlFor="specs">Teknik özellikler (GTİP kontrolü için)</label><textarea id="specs" name="specs" className="fi" rows={2} defaultValue={String(p.specs ?? '')} placeholder="ör. 52 cc benzinli iki zamanlı motor, 1,4 kW, sırt tipi" /></div>
      {f('unit_weight_kg', 'Birim brüt ağırlık (kg) · ör. 6,5')}{f('units_per_carton', 'Koli içi adet', { type: 'number', step: '1' })}{f('carton_kg', 'Koli brüt ağırlık (kg) · ör. 27,5')}{f('carton_dims', 'Koli ölçüsü (cm) · ör. 105×36×40')}
      {f('sale_price', 'Satış fiyatı (₺, KDV hariç) · kâr marjı için')}
      <fieldset className="full" style={{ border: '1px solid var(--ln)', borderRadius: 6, padding: '10px 14px' }}><legend style={{ padding: '0 6px', fontWeight: 600 }}>Zorunlu direktifler (uygunluk beyanında bulunması gerekenler)</legend>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(260px,1fr))', gap: '6px 14px' }}>{COMMON_DIRECTIVES.map(d => <label key={d.key} style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 400 }}><input type="checkbox" name="dir" value={d.key} defaultChecked={has(d.key)} />{d.label}</label>)}</div>
        <label htmlFor="dir_other" style={{ marginTop: 10 }}>Diğer (virgülle ayırın)</label><input id="dir_other" name="dir_other" className="fi" defaultValue={other} placeholder="ör. 2009/125/EC" />
        <p className="sml muted" style={{ margin: '6px 0 0' }}>Bu üründen gelen her uygunluk beyanında bu direktifler aranır; eksik olan kırmızı uyarı verir. Hangi direktiflerin gerektiğini gümrük müşaviriniz veya belgelendirme kuruluşuyla teyit edin.</p>
      </fieldset>
      <div className="full"><label htmlFor="notes">Notlar</label><textarea id="notes" name="notes" className="fi" defaultValue={String(p.notes ?? '')} /></div>
    </div>
    <p className="note">GTİP'i burada elle değiştirirseniz önceki onay kalkar; ürün sayfasındaki “GTİP kontrolü” bölümünden kontrol edip onaylayın.</p>
  </ActionForm>);
}
