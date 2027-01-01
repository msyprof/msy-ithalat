import DosyaNo from '@/components/DosyaNo';
import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { PageHead, StatusPill, Empty } from '@/components/ui';
import { haveTypes } from '@/lib/models';
import { STATUS, fmtUsd, fmtDate, requiredFor } from '@/lib/domain';

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; durum?: string; ted?: string }> }) {
  await requireUser('dosya');
  const sp = await searchParams;
  const q = String(sp.q ?? '').slice(0, 60), durum = sp.durum ?? '', ted = sp.ted ?? '';
  const like = '%' + q.replace(/[%_]/g, '') + '%';
  const sup = await sql`select id, short_name from suppliers order by short_name`;
  const rows = await sql`
    select f.*, s.short_name,
      coalesce((select sum(qty * unit_price) from import_items where file_id = f.id), 0) as total,
      (select coalesce(json_agg(json_build_object('model', model, 'needs_cert', needs_cert)), '[]') from import_items where file_id = f.id) as items,
      (select coalesce(json_agg(json_build_object('id', id, 'doc_type', doc_type, 'original_name', original_name, 'ai_status', ai_status, 'item_models', item_models, 'label_kind', label_kind,
        'ai_data', json_build_object('models_covered', ai_data->'models_covered', 'model', ai_data->>'model', 'label_type', ai_data->>'label_type', 'labels', ai_data->'labels'))), '[]') from documents where file_id = f.id and deleted_at is null) as docs
    from import_files f join suppliers s on s.id = f.supplier_id
    where ${q ? sql`(f.file_no ilike ${like} or f.title ilike ${like} or coalesce(f.container_no,'') ilike ${like} or coalesce(f.pi_no,'') ilike ${like} or exists (select 1 from documents d where d.file_id = f.id and d.deleted_at is null and d.doc_type in ('CI','PL','PI') and d.ai_data->>'doc_no' ilike ${like}) or exists (select 1 from import_items i where i.file_id = f.id and i.model ilike ${like}))` : sql`true`}
      and ${/^[0-6]$/.test(durum) ? sql`f.status = ${Number(durum)}` : sql`true`}
      and ${/^[0-9a-f-]{36}$/.test(ted) ? sql`f.supplier_id = ${ted}` : sql`true`}
    order by f.created_at desc`;
  return (<>
    <PageHead title="İthalat dosyaları" sub="Her ithalat bir dosya: belgeler, sevkiyat, ödemeler ve maliyet içinde."><Link className="btn p" href="/dosyalar/yeni">+ Yeni ithalat</Link></PageHead>
    <div className="card">
      <form className="fl"><input name="q" defaultValue={q} placeholder="Fatura no, dosya, ürün, konteyner ara" aria-label="Ara" />
        <select name="durum" defaultValue={durum} aria-label="Durum"><option value="">Tüm durumlar</option>{STATUS.map((x, i) => <option key={x} value={i}>{x}</option>)}</select>
        <select name="ted" defaultValue={ted} aria-label="Tedarikçi"><option value="">Tüm tedarikçiler</option>{sup.map(x => <option key={x.id} value={x.id}>{x.short_name}</option>)}</select>
        <button className="btn">Filtrele</button></form>
      {!rows.length ? <Empty>Kayıt bulunamadı.</Empty> : <div className="scroll"><table className="t"><thead><tr><th>Dosya no</th><th>Konu</th><th>Tedarikçi</th><th>Konteyner</th><th>Yükleme</th><th>Varış</th><th className="n">Tutar</th><th>Durum</th><th>Belgeler</th></tr></thead><tbody>
        {rows.map(r => { const have = haveTypes(r, r.items, r.docs); const rq = requiredFor(r.status); const m = rq.filter(d => !have.has(d.code)).length;
          return <tr key={r.id}><td><Link className="rowlink" href={`/dosyalar/${r.file_no}`}><DosyaNo no={r.file_no} alt /></Link>{r.is_historic && <div className="sml muted">aktarılan</div>}</td><td>{r.title}</td><td>{r.short_name}</td><td>{r.container_type ?? '—'}<div className="sml muted">{r.container_no ?? ''}</div></td><td>{fmtDate(r.etd)}</td><td>{fmtDate(r.eta)}</td><td className="n">{fmtUsd(r.total)}</td><td><StatusPill s={r.status} /></td>
            <td><span className={'pill ' + (m ? 'r' : 'ok')}>{rq.length - m}/{rq.length}{m ? ` · ${m} eksik` : ''}</span></td></tr>; })}
      </tbody></table></div>}
    </div>
  </>);
}
