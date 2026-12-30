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
  const cur = P.drafts.find(x => x.draft.models.includes(sp.m ?? '') || x.draft.key === sp.m) ?? P.drafts[0];
  const [imp] = await sql`select value from app_settings where key = 'ithalatci'`;
  const rows = cur ? await sql`select model, doc_date::text, fields from doc_drafts where file_id = ${d.f.id} and model = any(${[cur.draft.key, ...cur.draft.models]}) order by updated_at desc` : [];
  const own = rows.find(r => r.model === cur?.draft.key && r.fields?.v === '2');
  // Eski usulde (model bazında) kaydedilmiş taslaktan yalnızca elle yazılan bilgiler alınır; ürün adı ve mevzuat yeniden hazırlanır
  const old = rows.find(r => r.fields?.v !== '2')?.fields as Record<string, string> | undefined;
  const saved = own ? { date: own.doc_date as string | null, fields: own.fields as Record<string, string> } : old ? { date: null, fields: Object.fromEntries(['address', 'place', 'signName', 'signTitle', 'serial'].filter(k => old[k] && !(k.startsWith('sign') && /\(/.test(old.signName ?? '')) && !(k === 'signTitle' && !old.signName)).map(k => [k, old[k]])) } : null;
  return (<>
    <PageHead title={<>Uygunluk beyanı taslakları <span style={{ fontWeight: 500, color: 'var(--mu)' }}>· {no}</span></>} sub="Aynı tür ürünün bütün modelleri tek beyanda toplanır. Taslağı üretici kontrol edip imzalar.">
      <Link className="btn" href={`/dosyalar/${no}?sekme=tse`}>← TSE / Gümrük belgeleri</Link></PageHead>
    {!cur ? <div className="card"><p className="muted">Bu dosyada sertifika gerektiren kalem yok.</p></div> : <>
      <nav className="tabs no-print" style={{ flexWrap: 'wrap', overflow: 'visible' }} data-wrap>{P.drafts.map(x => <Link key={x.draft.key} href={`/dosyalar/${no}/beyan?m=${encodeURIComponent(x.draft.models[0])}`} className={x === cur ? 'on' : ''}><b>{x.draft.productName}</b> <span className="sml">{x.model}</span> {x.optional ? <span className="pill n">Zorunlu değil</span> : !x.unsigned.length ? <span className="pill ok">İmzalı var</span> : <span className="pill w">İmzalı yok{x.unsigned.length < x.draft.models.length ? `: ${x.unsigned.join(', ')}` : ''}</span>}</Link>)}</nav>
      {cur.optional && <div className="amsg w no-print" style={{ maxWidth: 'none', marginTop: 0, marginBottom: 12 }}>Bu akülerin GTİP’i yalnızca pil tebliğine tabi. Türkiye’ye ithalatta uygunluk beyanı yerine <b>Çevre Uyum İzni</b> ve <b>akredite laboratuvar raporu</b> aranır. Beyan, üreticiden alınırsa dosyada bulunması yararlı bir AB belgesidir.</div>}
      <DocDraftEditor key={cur.draft.key} no={no} today={todayIst()} draft={cur.draft} window={cur.window} saved={saved}
        importer={(imp?.value as Record<string, string>) ?? null} />
    </>}
  </>);
}
