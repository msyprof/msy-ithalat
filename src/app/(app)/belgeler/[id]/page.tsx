import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { PageHead } from '@/components/ui';
import ActionForm from '@/components/ActionForm';
import ExtractEditor from './ExtractEditor';
import { rereadDoc } from '../actions';
import { docType, fmtNum } from '@/lib/domain';
import { aiProvider } from '@/lib/ai';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireUser('belge');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [d] = await sql`select d.*, f.file_no from documents d join import_files f on f.id = d.file_id where d.id = ${id}`;
  if (!d) notFound();
  return (<>
    <PageHead title={docType(d.doc_type)?.label ?? d.doc_type} sub={<>{d.original_name} · <Link href={`/dosyalar/${d.file_no}?sekme=belgeler`}>{d.file_no}</Link></>}>
      <a className="btn" href={`/belge/${d.id}`} target="_blank" rel="noopener">Belgeyi aç</a><a className="btn" href={`/belge/${d.id}?indir=1`}>İndir</a></PageHead>
    <div className="g2" style={{ gridTemplateColumns: 'minmax(0,1.6fr) minmax(0,1fr)' }}>
      <div className="card"><h2>Yapay zekânın okuduğu bilgiler {d.ai_data?._duzeltildi && <span className="pill w">Elle düzeltildi</span>}</h2>
        {d.ai_status === 'okundu' && d.ai_data ? <><p className="sml muted" style={{ marginTop: -6 }}>Yanlış okunan bir değer varsa düzeltip kaydedin; karşılaştırmalar düzeltilmiş değerle yapılır ve düzeltme işlem kaydına yazılır.</p><ExtractEditor id={d.id} data={d.ai_data} /></>
          : d.ai_status === 'hata' ? <div className="amsg e">Okunamadı: {d.ai_error}</div>
          : d.ai_status === 'desteklenmiyor' ? (d.mime === 'application/vnd.ms-excel' || d.mime === 'application/msword'
            ? <p className="msg w" style={{ margin: 0 }}>Bu dosya eski Office biçiminde ({d.mime === 'application/msword' ? '.doc' : '.xls'}); yapay zekâ bu biçimi okuyamıyor. Dosyayı Excel/Word’de açıp <b>Farklı Kaydet → {d.mime === 'application/msword' ? 'PDF' : 'Excel Çalışma Kitabı (.xlsx)'}</b> ile kaydedin ve yeniden yükleyin.</p>
            : <p className="muted">Bu belge türü yalnızca arşivlenir.</p>) : <p className="muted">Okuma bekleniyor.</p>}
        {(d.ai_status === 'hata' || d.ai_status === 'okundu' || d.ai_status === 'bekliyor') && <div style={{ marginTop: 14 }}><ActionForm action={rereadDoc} confirm={d.ai_status === 'okundu' ? 'Yeniden okunursa elle yapılan düzeltmeler silinir. Devam edilsin mi?' : undefined}><input type="hidden" name="id" value={d.id} /><button className="btn">Yeniden oku</button></ActionForm></div>}
      </div>
      <div className="card"><h2>Belge bilgileri</h2><dl className="kv">
        <dt>Dosya adı</dt><dd style={{ overflowWrap: 'anywhere' }}>{d.original_name}</dd><dt>Tür</dt><dd>{d.mime}</dd><dt>Boyut</dt><dd>{fmtNum(Number(d.size_bytes) / 1024)} KB</dd>
        <dt>Yüklenme</dt><dd>{new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Istanbul' }).format(d.uploaded_at)}</dd>
        <dt>Kaynak</dt><dd>{d.source === 'aktarim' ? `Eski kayıt aktarımı${d.source_path ? ' · ' + d.source_path : ''}` : 'Yükleme'}</dd>
        <dt>Parmak izi</dt><dd className="sml" style={{ overflowWrap: 'anywhere' }}>{d.sha256}</dd>
        <dt>Okuyan</dt><dd>{d.ai_model ?? '—'}{d.ai_confidence != null && ` · güven %${Math.round(Number(d.ai_confidence) * 100)}`}</dd></dl>
        {d.ai_data?.notes && <div className="amsg o" style={{ marginTop: 12 }}>Yapay zekâ notu: {String(d.ai_data.notes)}</div>}
        {aiProvider() === 'mock' && <p className="note">Sistem şu an test modunda: yalnızca örnek belgeler okunur.</p>}
      </div>
    </div>
  </>);
}
