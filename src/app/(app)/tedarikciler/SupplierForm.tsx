import ActionForm from '@/components/ActionForm';
import { saveSupplier } from './actions';

type S = Record<string, string | null>;
export default function SupplierForm({ s = {} }: { s?: S }) {
  const f = (k: string, l: string, o: { full?: boolean; type?: string; req?: boolean } = {}) =>
    <div className={o.full ? 'full' : ''}><label htmlFor={k}>{l}{o.req ? ' *' : ''}</label><input id={k} name={k} className="fi" type={o.type || 'text'} defaultValue={s[k] ?? ''} required={o.req} /></div>;
  return (<ActionForm action={saveSupplier} submit="Kaydet">
    <input type="hidden" name="id" value={s.id ?? ''} />
    <div className="form-grid">
      {f('name', 'Firma unvanı', { req: true, full: true })}
      {f('short_name', 'Kısa ad (listelerde)', { req: true })}{f('city', 'Şehir / bölge')}{f('country', 'Ülke')}
      {f('contact_name', 'İlgili kişi')}{f('email', 'E-posta', { type: 'email' })}{f('phone', 'Telefon / WeChat')}
      {f('product_groups', 'Ürün grupları', { full: true })}
      <div className="full"><label htmlFor="bank_info">Banka bilgileri</label><textarea id="bank_info" name="bank_info" className="fi" defaultValue={s.bank_info ?? ''} /></div>
      <div className="full"><label htmlFor="notes">Notlar</label><textarea id="notes" name="notes" className="fi" defaultValue={s.notes ?? ''} /></div>
    </div>
  </ActionForm>);
}
