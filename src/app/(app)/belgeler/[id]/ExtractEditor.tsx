'use client';
import { useState } from 'react';
import ActionForm from '@/components/ActionForm';
import { editExtracted } from '../actions';

const LABELS: Record<string, string> = { doc_no: 'Belge no', bl_no: 'B/L no', date: 'Tarih', seller: 'Satıcı', buyer: 'Alıcı', shipper: 'Gönderici', consignee: 'Alıcı (consignee)', notify_party: 'Notify', currency: 'Para birimi', incoterm: 'Teslim şekli', payment_terms: 'Ödeme şartı',
  port_of_loading: 'Yükleme limanı', port_of_discharge: 'Varış limanı', container_no: 'Konteyner no', seal_no: 'Mühür no', vessel: 'Gemi', voyage: 'Sefer', total_qty: 'Toplam adet', total_amount: 'Toplam tutar', packages: 'Koli', gross_weight_kg: 'Brüt kg', net_weight_kg: 'Net kg', cbm: 'Hacim (m³)',
  payment_date: 'Ödeme tarihi', amount: 'Tutar', sender: 'Gönderen', beneficiary: 'Alıcı', beneficiary_bank: 'Alıcı banka', reference: 'Referans', invoice_ref: 'Fatura ref.',
  cert_kind: 'Belge türü', manufacturer: 'Üretici', manufacturer_address: 'Üretici adresi', product_name: 'Ürün', report_no: 'Rapor no', issuer_lab: 'Laboratuvar', applicant: 'Başvuran', issue_date: 'Tarih', result: 'Sonuç', signatory: 'İmzalayan',
  cert_no: 'Sertifika no', issuer: 'Belgeyi veren', holder: 'Belge sahibi', expiry_date: 'Geçerlilik sonu', rated_voltage: 'Voltaj', approval_no: 'AB tip onay no (motor)', approval_authority: 'Onayı veren kurum', lwa_measured: 'Ölçülen ses gücü LwA (dB)', lwa_guaranteed: 'Garanti ses gücü LwA (dB)',
  label_type: 'Etiket türü', brand: 'Marka', model: 'Model', voltage: 'Voltaj', power_or_speed: 'Güç/devir', made_in: 'Menşe', qty_in_carton: 'Koli içi adet', carton_no: 'Koli no', description_of_goods: 'Mal tanımı', freight_terms: 'Navlun' };
type V = string | number | boolean | null | string[] | Record<string, unknown>[];

export default function ExtractEditor({ id, data }: { id: string; data: Record<string, V> }) {
  const [d, setD] = useState<Record<string, V>>(data);
  const scalars = Object.keys(d).filter(k => !['items', 'confidence', 'notes', '_duzeltildi'].includes(k) && !k.startsWith('_') && !Array.isArray(d[k]) && (typeof d[k] !== 'object' || d[k] === null));
  const lists = Object.keys(d).filter(k => Array.isArray(d[k]) && k !== 'items' && k !== 'labels');
  const items = Array.isArray(d.items) ? d.items as Record<string, unknown>[] : null;
  const setItem = (i: number, k: string, v: string) => setD({ ...d, items: items!.map((x, j) => j === i ? { ...x, [k]: ['qty', 'unit_price', 'amount', 'cartons', 'gross_weight_kg'].includes(k) ? (v === '' ? null : Number(v.replace(',', '.'))) : v } : x) });
  const val = (k: string, v: string) => { const old = d[k]; setD({ ...d, [k]: typeof old === 'boolean' ? v === 'true' : typeof old === 'number' ? (v === '' ? null : Number(v.replace(',', '.'))) : v === '' ? null : v }); };
  return (<ActionForm action={editExtracted} submit="Düzeltmeleri kaydet">
    <input type="hidden" name="id" value={id} /><input type="hidden" name="data" value={JSON.stringify(d)} />
    <div className="form-grid">{scalars.map(k => <div key={k}><label>{LABELS[k] ?? k}</label>
      {typeof d[k] === 'boolean' ? <select className="fi" value={String(d[k])} onChange={e => val(k, e.target.value)}><option value="true">Var / evet</option><option value="false">Yok / hayır</option></select>
        : <input className="fi" value={d[k] == null ? '' : String(d[k])} onChange={e => val(k, e.target.value)} />}</div>)}
      {lists.map(k => <div key={k} className="full"><label>{k === 'models_covered' ? 'Kapsanan modeller (virgülle)' : k === 'standards' ? 'Standartlar (virgülle)' : k === 'directives' ? 'Direktifler (virgülle)' : k}</label>
        <input className="fi" value={(d[k] as string[]).join(', ')} onChange={e => setD({ ...d, [k]: e.target.value.split(',').map(x => x.trim()).filter(Boolean) })} /></div>)}
    </div>
    {Array.isArray(d.labels) && d.labels.length > 1 && <p className="sml">Bu fotoğrafta {d.labels.length} etiket okundu: <b>{(d.labels as Record<string, unknown>[]).map(l => String(l.model ?? 'okunamadı')).join(', ')}</b></p>}
    {items && <><h2 style={{ marginTop: 18 }}>Kalemler</h2><div className="scroll"><table className="t"><thead><tr><th>Model</th><th>Açıklama</th><th>Adet</th><th>Birim fiyat</th><th>Tutar</th></tr></thead><tbody>
      {items.map((it, i) => <tr key={i}>{['model', 'description', 'qty', 'unit_price', 'amount'].map(k => <td key={k}><input className="fi" style={{ width: k === 'description' ? 220 : 120 }} value={it[k] == null ? '' : String(it[k])} onChange={e => setItem(i, k, e.target.value)} aria-label={k} /></td>)}</tr>)}
    </tbody></table></div></>}
  </ActionForm>);
}
