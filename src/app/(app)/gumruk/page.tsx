import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { PageHead, Flow, StatusPill, Empty } from '@/components/ui';
import { CUSTOMS, fmtDate } from '@/lib/domain';

export default async function Page() {
  await requireUser('gumruk');
  const rows = await sql`select f.*, s.short_name, (select count(*)::int from import_items i where i.file_id = f.id and i.gtip is null) as no_gtip from import_files f join suppliers s on s.id = f.supplier_id where f.status >= 3 order by f.eta desc nulls last`;
  return (<>
    <PageHead title="Gümrük ve GTİP" sub="Müşavir sisteme girmez; beyanname ve masraf belgelerini siz yüklersiniz." />
    {!rows.length ? <div className="card"><Empty>Yolda veya gümrükte dosya yok.</Empty></div> : rows.map(f => (
      <div className="card" key={f.id} style={{ marginBottom: 12 }}><h2 style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}><Link href={`/dosyalar/${f.file_no}?sekme=gumruk`}>{f.file_no} · {f.title}</Link><StatusPill s={f.status} /></h2>
        <Flow labels={CUSTOMS.slice(1)} current={f.customs_stage - 1} />
        <div className="sml muted">{f.short_name} · Varış: {f.pod ?? '—'} ({fmtDate(f.eta)}) · Beyanname: {f.customs_decl_no ?? '—'} · {f.customs_line ?? 'Hat bilgisi yok'}{f.no_gtip ? ` · ${f.no_gtip} kalemde GTİP eksik` : ''}</div></div>))}
  </>);
}
