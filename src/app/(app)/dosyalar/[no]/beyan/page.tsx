import DosyaNo from '@/components/DosyaNo';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { loadFile } from '@/lib/files';
import { customsPack } from '@/lib/customs-docs';
import { todayIst } from '@/lib/domain';
import { trDate } from '@/lib/declaration';
import { imzaBelirsiz } from '@/lib/models';
import { ithalatciDoldur } from '@/lib/beyan-alan';
import { PageHead } from '@/components/ui';
import DocDraftEditor from './DocDraftEditor';
import Gerekenler from './Gerekenler';
import EtiketEsle from '../EtiketEsle';
import { eksikOkuma } from '@/lib/etiket-ce';
import ImzaPanel from './ImzaPanel';
import { gelenler, imzaUrl, type Istek } from '@/lib/imza';
import { gecKaldi, mesaj } from '@/lib/imza-hazirla';

const gun = (x: Date | string) => new Date(x).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric' });

export default async function Page({ params, searchParams }: { params: Promise<{ no: string }>; searchParams: Promise<{ m?: string }> }) {
  await requireUser('dosya');
  const { no } = await params; const sp = await searchParams;
  const d = await loadFile(no); if (!d) notFound();
  const kararlar = d.decisions.filter(x => x.decision === 'kabul').map(x => String(x.check_key));
  const P = await customsPack(d.f, d.items, d.docs, d.approvedCe, d.prodDirs, kararlar);
  const cur = P.drafts.find(x => x.draft.models.includes(sp.m ?? '') || x.draft.key === sp.m) ?? P.drafts[0];
  const [imp] = await sql`select value from app_settings where key = 'ithalatci'`;
  const rows = cur ? await sql`select model, doc_date::text, fields from doc_drafts where file_id = ${d.f.id} and model = any(${[cur.draft.key, ...cur.draft.models]}) order by updated_at desc` : [];
  const own = rows.find(r => r.model === cur?.draft.key && r.fields?.v === '2');
  // Eski usulde (model bazında) kaydedilmiş taslaktan yalnızca elle yazılan bilgiler alınır; ürün adı ve mevzuat yeniden hazırlanır
  const old = rows.find(r => r.fields?.v !== '2')?.fields as Record<string, string> | undefined;
  const saved = own ? { date: own.doc_date as string | null, fields: own.fields as Record<string, string> } : old ? { date: null, fields: Object.fromEntries(['address', 'place', 'signName', 'signTitle', 'serial'].filter(k => old[k] && !(k.startsWith('sign') && /\(/.test(old.signName ?? '')) && !(k === 'signTitle' && !old.signName)).map(k => [k, old[k]])) } : null;
  const istekler = await sql`select * from imza_istekleri where file_id = ${d.f.id} order by created_at desc limit 5` as unknown as (Istek & { created_at: Date; opened_at: Date | null })[];
  const linkler = []; for (const i of istekler) { const g = await gelenler(i.id), url = imzaUrl(i.id), aktif = !i.revoked_at && new Date(i.expires_at) > new Date();
    linkler.push({ id: i.id, url: aktif ? url : '', mesaj: aktif ? mesaj(i.mode, url, i.gruplar.map(x => x.name)) : '', durum: i.revoked_at ? 'iptal' : aktif ? 'aktif' : 'bitti', mode: i.mode, at: gun(i.created_at), exp: gun(i.expires_at), acildi: i.opened_at ? gun(i.opened_at) : null,
      gruplar: i.gruplar.map(x => ({ name: x.name, models: x.models.join(', '), docs: (g[x.key] ?? []).map(y => ({ id: y.id, name: y.name, ai: y.ai, signed: y.signed, date: y.date ? trDate(y.date) : null, gec: !!(y.date && cur?.window.hi && y.date > cur.window.hi) })) })) }); }
  return (<>
    <PageHead title={<>Uygunluk beyanı taslakları <span style={{ fontWeight: 500, color: 'var(--mu)' }}>· <DosyaNo no={no} /></span></>} sub="Aynı tür ürünün bütün modelleri tek beyanda toplanır. Taslağı üretici kontrol edip imzalar.">
      <Link className="btn" href={`/dosyalar/${no}?sekme=tse`}>← TSE / Gümrük belgeleri</Link></PageHead>
    {!cur ? <div className="card"><p className="muted">Bu dosyada sertifika gerektiren kalem yok.</p></div> : <>
      <nav className="tabs no-print" style={{ flexWrap: 'wrap', overflow: 'visible' }} data-wrap>{P.drafts.map(x => <Link key={x.draft.key} href={`/dosyalar/${no}/beyan?m=${encodeURIComponent(x.draft.models[0])}`} className={x === cur ? 'on' : ''}><b>{x.draft.productName}</b> <span className="sml">{x.model}</span> {x.optional ? <span className="pill n">Zorunlu değil</span> : !x.unsigned.length ? <span className="pill ok">İmzalı var</span> : <span className="pill w">İmzalı yok{x.unsigned.length < x.draft.models.length ? `: ${x.unsigned.join(', ')}` : ''}</span>}</Link>)}</nav>
      {cur.optional && <div className="amsg w no-print" style={{ maxWidth: 'none', marginTop: 0, marginBottom: 12 }}>Bu akülerin GTİP’i yalnızca pil tebliğine tabi. Türkiye’ye ithalatta uygunluk beyanı yerine <b>Çevre Uyum İzni</b> ve <b>akredite laboratuvar raporu</b> aranır. Beyan, üreticiden alınırsa dosyada bulunması yararlı bir AB belgesidir.</div>}
      <Gerekenler yalniz no={no} P={P} docs={d.docs as never} kararlar={kararlar} adres={!!ithalatciDoldur(imp?.value as Record<string, string>, P.importerHint).adres} eta={!!d.f.eta} status={Number(d.f.status)} />
      <div className="no-print"><EtiketEsle ids={eksikOkuma(d.docs.filter(x => x.doc_type !== 'ET'))} /></div>
      <ImzaPanel no={no} gec={gecKaldi(cur.draft, todayIst())} linkler={linkler} gruplar={P.drafts.filter(x => !x.optional).map(x => ({ key: x.draft.key, name: x.draft.productName, models: x.model, imzali: !x.unsigned.length, bos: !x.draft.lines.length, liste: x.draft.models,
        belgeler: d.docs.filter(y => (y.doc_type === 'UB' && y.source !== 'imza_linki' && x.draft.signedDocs.some(z => z.id === y.id)) || (y.doc_type === 'EK' && y.source === 'taslak' && (y.item_models ?? []).some((m: string) => x.draft.models.includes(m)))).map(y => ({ id: y.id as string, name: y.original_name as string, taslak: y.source === 'taslak', imzasiz: imzaBelirsiz(y) })) }))} />
      <DocDraftEditor key={cur.draft.key + '|' + cur.draft.basis.map(b => b.no).join() + cur.draft.noise + cur.draft.standards.join()} no={no} today={todayIst()} draft={cur.draft} window={cur.window} imzali={!cur.unsigned.length} saved={saved}
        importer={ithalatciDoldur(imp?.value as Record<string, string>, P.importerHint)} />
    </>}
  </>);
}
