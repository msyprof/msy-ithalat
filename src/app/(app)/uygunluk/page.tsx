import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { loadAll } from '@/lib/files';
import { PageHead, Empty } from '@/components/ui';

const P = (s: string) => <span className={'pill ' + (s === 'ok' ? 'ok' : s === 'bad' ? 'r' : 'w')}>{s === 'ok' ? 'Uygun' : s === 'bad' ? 'Sorunlu' : 'Kontrol et'}</span>;
export default async function Page() {
  await requireUser('belge');
  const all = await loadAll();
  const cert = all.flatMap(x => x.A.cert.map(c => ({ no: x.f.file_no, c })));
  const label = all.flatMap(x => x.A.label.map(c => ({ no: x.f.file_no, c })));
  const noCert = all.filter(x => x.f.status >= 2 && !x.docs.some(d => d.doc_type === 'CE' || d.doc_type === 'TR' || d.doc_type === 'UB'));
  return (<>
    <PageHead title="Sertifika ve etiket kontrolü" sub="CE sertifikası, uygunluk beyanı, EMC / Makine / LVD / RoHS test raporları ve etiket fotoğrafları." />
    {noCert.length > 0 && <div className="miss"><div><b>Sertifikası yüklenmemiş dosyalar</b><span>{noCert.map(x => x.f.file_no).join(', ')}</span></div></div>}
    <div className="card" style={{ marginBottom: 16 }}><h2>Sertifika ve test raporları</h2>{!cert.length ? <Empty>Okunmuş sertifika yok.</Empty> :
      <div className="scroll"><table className="t"><thead><tr><th>Dosya</th><th>Belge</th><th>Kontrol</th><th>Açıklama</th><th>Sonuç</th></tr></thead><tbody>
        {cert.map((x, i) => <tr key={i}><td><Link className="rowlink" href={`/dosyalar/${x.no}?sekme=kontrol`}>{x.no}</Link></td><td className="sml">{x.c.doc}<div className="muted">{x.c.name}</div></td><td><b>{x.c.label}</b></td><td className="sml">{x.c.note}</td><td>{P(x.c.status)}</td></tr>)}</tbody></table></div>}
      <p className="note">Bilgi: 50 V DC altındaki akülü el aletleri Makine Direktifi kapsamındadır; LVD şarj cihazına uygulanır. AB’de Makine Direktifi’nin yerini 2023/1230 sayılı Makine Tüzüğü alıyor; Türkiye’deki karşılığını güncel mevzuatla teyit edin.</p></div>
    <div className="card"><h2>Etiket kontrolleri</h2>{!label.length ? <Empty>Okunmuş etiket fotoğrafı yok.</Empty> :
      <div className="scroll"><table className="t"><thead><tr><th>Dosya</th><th>Etiket</th><th>Kontrol</th><th>Açıklama</th><th>Sonuç</th></tr></thead><tbody>
        {label.map((x, i) => <tr key={i}><td><Link className="rowlink" href={`/dosyalar/${x.no}?sekme=kontrol`}>{x.no}</Link></td><td className="sml">{x.c.doc}</td><td><b>{x.c.label}</b></td><td className="sml">{x.c.note}</td><td>{P(x.c.status)}</td></tr>)}</tbody></table></div>}</div>
  </>);
}
