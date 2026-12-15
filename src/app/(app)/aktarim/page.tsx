import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { PageHead } from '@/components/ui';
import Importer from './Importer';

export default async function Page() {
  await requireUser('aktarim');
  const suppliers = await sql<{ id: string; short_name: string }[]>`select id, short_name from suppliers order by short_name`;
  const files = await sql<{ file_no: string; title: string }[]>`select file_no, title from import_files order by file_no desc`;
  const batches = await sql`select created_at, root_name, file_count from import_batches order by created_at desc limit 10`;
  return (<>
    <PageHead title="Eski kayıt aktarımı" sub="Bilgisayarınızdaki eski ithalat klasörlerini sisteme kopyalar. Orijinal dosyalara dokunulmaz." />
    <div className="g2" style={{ marginBottom: 16 }}>
      <div className="card"><h2>Nasıl çalışır?</h2><ol className="sml" style={{ paddingLeft: 18, margin: 0 }}>
        <li>Klasörü seçersiniz. Tarayıcı dosyaları <b>yalnızca okur</b>; silme, taşıma veya değiştirme yetkisi yoktur.</li>
        <li>Her dosyanın dijital parmak izi (SHA-256) bilgisayarınızda hesaplanır.</li>
        <li>Sistem belge türünü dosya adından tahmin eder; siz düzeltirsiniz.</li>
        <li>“Aktar” dediğinizde kopyalar yüklenir; sunucu parmak izini yeniden hesaplar ve aynı değilse dosyayı reddeder.</li>
        <li>Desteklenen belgeler yapay zekâ ile okunur; sonuçları dosyanın Kontrol sekmesinde görürsünüz.</li></ol></div>
      <div className="card"><h2>Önceki aktarımlar</h2>{batches.length ? <table className="t"><tbody>{batches.map((b, i) => <tr key={i}><td className="sml">{new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Istanbul' }).format(b.created_at)}</td><td>{b.root_name}</td><td className="n">{b.file_count} dosya</td></tr>)}</tbody></table> : <p className="sml muted">Henüz aktarım yapılmadı.</p>}
        <p className="note">Öneri: önce tek bir eski ithalat klasörüyle deneyin, sonuçları kontrol edin, sonra kalanları aktarın.</p></div>
    </div>
    <div className="card"><Importer suppliers={suppliers} files={files} /></div>
  </>);
}
