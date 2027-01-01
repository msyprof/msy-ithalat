import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { loadAll } from '@/lib/files';
import { belgeNolari } from '@/lib/belge-no';
import { PageHead, Empty } from '@/components/ui';

export default async function Page() {
  await requireUser('belge');
  const all = await loadAll(), nos = await belgeNolari();
  const open = all.flatMap(x => x.A.open.map(c => ({ no: x.f.file_no, bn: nos.get(x.f.file_no), title: x.f.title, c })));
  const asked = all.flatMap(x => x.A.bad.filter(c => x.A.dec.get(c.key)?.decision === 'sor').map(c => ({ no: x.f.file_no, bn: nos.get(x.f.file_no), sup: x.f.short_name, c })));
  return (<>
    <PageHead title="Belge kontrolü" sub="Yapay zekâ belgeleri okur, sistem sabit kurallarla karşılaştırır, son kararı siz verirsiniz." />
    <div className="g2">
      <div className="card"><h2>Karar bekleyen tutarsızlıklar ({open.length})</h2>
        {!open.length ? <Empty>Açık tutarsızlık yok.</Empty> : open.map((o, i) => <Link key={i} className="al r" href={`/dosyalar/${o.no}?sekme=kontrol`}><i /><div><b>{o.bn ?? o.no} · {o.c.label}</b><span>{o.c.note}{o.bn ? ` (${o.no})` : ''}</span></div></Link>)}</div>
      <div className="card"><h2>Tedarikçiye sorulacaklar ({asked.length})</h2>
        {!asked.length ? <Empty>Liste boş.</Empty> : <><p className="sml muted" style={{ marginTop: -6 }}>Bu listeyi kopyalayıp tedarikçinize e-posta veya WeChat ile gönderebilirsiniz.</p>
          <textarea className="fi" readOnly rows={Math.min(14, asked.length * 2 + 2)} value={asked.map(a => `[${a.sup} · ${a.bn ?? a.no}] ${a.c.label}: ${a.c.note ?? ''}`).join('\n')} aria-label="Sorulacaklar" /></>}</div>
    </div>
  </>);
}
