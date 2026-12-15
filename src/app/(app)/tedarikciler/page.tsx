import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { PageHead, Empty } from '@/components/ui';
import { fmtUsd } from '@/lib/domain';

export default async function Page() {
  await requireUser('tedarikci');
  const rows = await sql`
    select s.*, 
      (select count(*)::int from import_files f where f.supplier_id = s.id) as files,
      (select coalesce(sum(i.qty * i.unit_price), 0) from import_items i join import_files f on f.id = i.file_id where f.supplier_id = s.id and f.pi_date >= date_trunc('year', now())) as year_total,
      (select coalesce(sum(p.amount), 0) from payments p join import_files f on f.id = p.file_id where f.supplier_id = s.id and p.paid_at is null) as open_amount,
      (select coalesce(sum(p.amount), 0) from payments p join import_files f on f.id = p.file_id where f.supplier_id = s.id and p.paid_at is not null) as paid_amount
    from suppliers s order by s.short_name`;
  return (<>
    <PageHead title="Tedarikçiler" sub={`${rows.length} tedarikçi · bakiyeler USD`}><Link className="btn p" href="/tedarikciler/yeni">+ Yeni tedarikçi</Link></PageHead>
    {!rows.length ? <div className="card"><Empty>Henüz tedarikçi yok. “Yeni tedarikçi” ile ekleyin.</Empty></div> :
    <div className="g3">{rows.map(r => (
      <Link key={r.id} href={`/tedarikciler/${r.id}`} className="card" style={{ textDecoration: 'none' }}>
        <h2 style={{ display: 'flex', justifyContent: 'space-between' }}>{r.short_name}<span className={'pill ' + (Number(r.open_amount) ? 'w' : 'ok')}>{Number(r.open_amount) ? 'Açık bakiye' : 'Bakiye yok'}</span></h2>
        <div className="sml muted">{r.name}<br />{[r.city, r.country].filter(Boolean).join(', ')}</div>
        <dl className="kv" style={{ marginTop: 12 }}>
          <dt>Bu yıl alım</dt><dd>{fmtUsd(r.year_total)}</dd><dt>Ödenecek</dt><dd>{fmtUsd(r.open_amount)}</dd><dt>Ödenen (toplam)</dt><dd>{fmtUsd(r.paid_amount)}</dd>
          <dt>İthalat dosyası</dt><dd>{r.files}</dd><dt>İlgili kişi</dt><dd>{r.contact_name || '—'}</dd>
        </dl>
      </Link>))}</div>}
  </>);
}
