import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { loadAll } from '@/lib/files';
import { belgeNolari } from '@/lib/belge-no';
import { PageHead, Empty } from '@/components/ui';

const P = (s: string) => <span className={'pill ' + (s === 'ok' ? 'ok' : s === 'bad' ? 'r' : 'w')}>{s === 'ok' ? 'Uygun' : s === 'bad' ? 'Sorunlu' : 'Kontrol et'}</span>;
export default async function Page() {
  await requireUser('belge');
  const all = await loadAll(), nos = await belgeNolari();
  const cert = all.flatMap(x => x.A.cert.map(c => ({ no: x.f.file_no, bn: nos.get(x.f.file_no), c })));
  const label = all.flatMap(x => x.A.label.map(c => ({ no: x.f.file_no, bn: nos.get(x.f.file_no), c })));
  const noCert = all.filter(x => x.f.status >= 2 && !x.docs.some(d => d.doc_type === 'CE' || d.doc_type === 'TR' || d.doc_type === 'UB'));
  return (<>
    <PageHead title="Sertifika ve etiket kontrolü" sub="CE sertifikası, uygunluk beyanı, EMC / Makine / LVD / RoHS test raporları ve etiket fotoğrafları." />
    {noCert.length > 0 && <div className="miss"><div><b>Sertifikası yüklenmemiş dosyalar</b><span>{noCert.map(x => nos.get(x.f.file_no) ?? x.f.file_no).join(', ')}</span></div></div>}
    <div className="card" style={{ marginBottom: 16 }}><h2>Sertifika ve test raporları</h2>{!cert.length ? <Empty>Okunmuş sertifika yok.</Empty> :
      <div className="scroll"><table className="t"><thead><tr><th>Dosya</th><th>Belge</th><th>Kontrol</th><th>Açıklama</th><th>Sonuç</th></tr></thead><tbody>
        {cert.map((x, i) => <tr key={i}><td><Link className="rowlink" href={`/dosyalar/${x.no}?sekme=kontrol`}>{x.bn ?? x.no}</Link>{x.bn && <div className="sml muted">{x.no}</div>}</td><td className="sml">{x.c.doc}<div className="muted">{x.c.name}</div></td><td><b>{x.c.label}</b></td><td className="sml">{x.c.note}</td><td>{P(x.c.status)}</td></tr>)}</tbody></table></div>}
      <p className="note">Bilgi: Akülü el aletleri makine mevzuatı kapsamındadır; LVD şarj cihazına uygulanır. Türkiye’de 20.01.2027’de 2006/42/AT’nin yerini Makine Emniyeti Yönetmeliği (2023/1230/AB, RG 16.10.2026/33402) alıyor.</p></div>
    <div className="card"><h2>Etiket kontrolleri</h2>{!label.length ? <Empty>Okunmuş etiket fotoğrafı yok.</Empty> :
      <div className="scroll"><table className="t"><thead><tr><th>Dosya</th><th>Etiket</th><th>Kontrol</th><th>Açıklama</th><th>Sonuç</th></tr></thead><tbody>
        {label.map((x, i) => <tr key={i}><td><Link className="rowlink" href={`/dosyalar/${x.no}?sekme=kontrol`}>{x.bn ?? x.no}</Link>{x.bn && <div className="sml muted">{x.no}</div>}</td><td className="sml">{x.c.doc}</td><td><b>{x.c.label}</b></td><td className="sml">{x.c.note}</td><td>{P(x.c.status)}</td></tr>)}</tbody></table></div>}</div>
  </>);
}
