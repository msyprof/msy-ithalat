import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { loadFile } from '@/lib/files';
import { customsPack } from '@/lib/customs-docs';
import { todayIst } from '@/lib/domain';
import { PageHead } from '@/components/ui';
import DocDraftEditor from './DocDraftEditor';

export default async function Page({ params, searchParams }: { params: Promise<{ no: string }>; searchParams: Promise<{ m?: string }> }) {
  await requireUser('dosya');
  const { no } = await params; const sp = await searchParams;
  const d = await loadFile(no); if (!d) notFound();
  const P = await customsPack(d.f, d.items, d.docs, d.approvedCe, d.prodDirs);
  const cur = P.drafts.find(x => x.model === sp.m) ?? P.drafts[0];
  const [imp] = await sql`select value from app_settings where key = 'ithalatci'`;
  const saved = cur ? (await sql`select doc_date::text, fields from doc_drafts where file_id = ${d.f.id} and model = ${cur.model}`)[0] : null;
  return (<>
    <PageHead title={<>Uygunluk beyanı taslakları <span style={{ fontWeight: 500, color: 'var(--mu)' }}>· {no}</span></>} sub="Üreticiye imzalatılacak AB Uygunluk Beyanı (EU Declaration of Conformity) taslağı, dosyadaki sertifika, rapor ve sevkiyat tarihlerinden hazırlanır.">
      <Link className="btn" href={`/dosyalar/${no}?sekme=tse`}>← TSE / Gümrük belgeleri</Link></PageHead>
    {!cur ? <div className="card"><p className="muted">Bu dosyada sertifika gerektiren kalem yok.</p></div> : <>
      <nav className="tabs no-print">{P.drafts.map(x => <Link key={x.model} href={`/dosyalar/${no}/beyan?m=${encodeURIComponent(x.model)}`} className={x.model === cur.model ? 'on' : ''}>{x.model} {x.signed ? <span className="pill ok">İmzalı var</span> : <span className="pill w">Taslak</span>}</Link>)}</nav>
      <DocDraftEditor key={cur.model} no={no} today={todayIst()} draft={cur.draft} window={cur.window} signed={cur.signed}
        saved={saved ? { date: saved.doc_date as string | null, fields: saved.fields as Record<string, string> } : null}
        importer={(imp?.value as Record<string, string>) ?? null} />
    </>}
  </>);
}
