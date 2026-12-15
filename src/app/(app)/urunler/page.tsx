import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { PageHead, Empty } from '@/components/ui';
import { fmtUsd, fmtNum } from '@/lib/domain';

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireUser('urun');
  const q = String((await searchParams).q ?? '').slice(0, 60);
  const like = '%' + q.replace(/[%_]/g, '') + '%';
  const rows = await sql`select p.*, s.short_name,
      (select i.unit_price from import_items i join import_files f on f.id = i.file_id where lower(i.model) = lower(p.model) order by f.pi_date desc nulls last limit 1) as last_price,
      (select coalesce(sum(i.qty),0) from import_items i where lower(i.model) = lower(p.model)) as total_qty
    from products p left join suppliers s on s.id = p.supplier_id
    where ${q ? sql`(p.model ilike ${like} or p.description ilike ${like} or coalesce(p.gtip,'') ilike ${like})` : sql`true`}
    order by p.model`;
  return (<>
    <PageHead title="Ürünler" sub={`${rows.length} model`}><Link className="btn p" href="/urunler/yeni">+ Yeni ürün</Link></PageHead>
    <div className="card"><form className="fl"><input name="q" defaultValue={q} placeholder="Model, açıklama veya GTİP ara" aria-label="Ara" /><button className="btn">Ara</button></form>
      {!rows.length ? <Empty>Kayıt yok.</Empty> : <div className="scroll"><table className="t"><thead><tr><th>Model</th><th>Açıklama</th><th>Tedarikçi</th><th>GTİP</th><th className="n">Son fiyat</th><th className="n">Birim ağırlık</th><th className="n">Toplam ithal</th></tr></thead><tbody>
        {rows.map(r => <tr key={r.id}><td><Link className="rowlink" href={`/urunler/${r.id}`}>{r.model}</Link></td><td>{r.description}</td><td>{r.short_name ?? '—'}</td><td>{r.gtip ?? '—'}</td><td className="n">{r.last_price ? fmtUsd(r.last_price, 2) : '—'}</td><td className="n">{r.unit_weight_kg ? fmtNum(r.unit_weight_kg, 2) + ' kg' : '—'}</td><td className="n">{fmtNum(r.total_qty)} adet</td></tr>)}
      </tbody></table></div>}</div>
  </>);
}
