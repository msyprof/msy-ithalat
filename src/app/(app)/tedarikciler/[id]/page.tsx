import DosyaNo from '@/components/DosyaNo';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { PageHead, StatusPill } from '@/components/ui';
import { fmtUsd, fmtDate } from '@/lib/domain';
import SupplierForm from '../SupplierForm';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireUser('tedarikci');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [s] = await sql`select * from suppliers where id = ${id}`;
  if (!s) notFound();
  const files = await sql`select f.file_no, f.title, f.status, f.pi_date, coalesce((select sum(qty*unit_price) from import_items where file_id = f.id),0) as total,
      coalesce((select sum(amount) from payments where file_id = f.id and paid_at is null),0) as open
    from import_files f where f.supplier_id = ${id} order by f.created_at desc`;
  return (<>
    <PageHead title={s.short_name} sub={s.name}><Link className="btn" href="/tedarikciler">← Tedarikçiler</Link></PageHead>
    <div className="card" style={{ marginBottom: 16 }}><h2>İthalat dosyaları</h2><div className="scroll"><table className="t"><thead><tr><th>Dosya</th><th>Konu</th><th>Proforma</th><th className="n">Tutar</th><th className="n">Ödenecek</th><th>Durum</th></tr></thead><tbody>
      {files.map(f => <tr key={f.file_no}><td><Link className="rowlink" href={`/dosyalar/${f.file_no}`}><DosyaNo no={f.file_no} alt /></Link></td><td>{f.title}</td><td>{fmtDate(f.pi_date)}</td><td className="n">{fmtUsd(f.total)}</td><td className="n">{fmtUsd(f.open)}</td><td><StatusPill s={f.status} /></td></tr>)}
      {!files.length && <tr><td colSpan={6} className="muted">Bu tedarikçiye ait dosya yok.</td></tr>}
    </tbody></table></div></div>
    <div className="card"><h2>Tedarikçi bilgileri</h2><SupplierForm s={s as never} /></div>
  </>);
}
