import DosyaNo from '@/components/DosyaNo';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { PageHead } from '@/components/ui';
import ActionForm from '@/components/ActionForm';
import ExtractEditor from './ExtractEditor';
import { rereadDoc, approveDoc, unapproveDoc, changeDocType, setDocModels } from '../actions';
import { ceAgainstApproved, prodDirMap } from '@/lib/doccompare';
import SilBtn from '@/components/SilBtn';
import DocCompareView from '@/components/DocCompare';
import { docType, fmtNum, DOC_TYPES } from '@/lib/domain';
import { aiProvider } from '@/lib/ai';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireUser('belge');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [d] = await sql`select d.*, f.file_no from documents d join import_files f on f.id = d.file_id where d.id = ${id}`;
  if (!d) notFound();
  const kalem = ['CE', 'UB', 'ET'].includes(d.doc_type) && !d.deleted_at ? (await sql`select distinct on (model) model, description from import_items where file_id = ${d.file_id} and needs_cert order by model`) : [];
  // Uygunluk beyanı: tedarikçinin (bu belge dışındaki) en son onaylı beyanıyla karşılaştırma
  let cmp = null;
  if (d.doc_type === 'UB' && d.ai_status === 'okundu' && d.ai_data) {
    const approved = await sql`select d2.id, d2.original_name, d2.ai_data, d2.approved_at, f2.file_no from documents d2 join import_files f2 on f2.id = d2.file_id
      where f2.supplier_id = (select supplier_id from import_files where id = ${d.file_id}) and d2.doc_type = 'UB' and d2.approved_at is not null and d2.deleted_at is null and d2.ai_data is not null order by d2.approved_at desc limit 60`;
    const models = (await sql`select model from import_items where file_id = ${d.file_id} and needs_cert`).map(r => String(r.model));
    const pd = await sql`select model, required_directives from products where cardinality(required_directives) > 0`;
    cmp = ceAgainstApproved([d], approved as never, models, prodDirMap(pd as never));
  }
  return (<>
    <PageHead title={docType(d.doc_type)?.label ?? d.doc_type} sub={<>{d.original_name} · <Link href={`/dosyalar/${d.file_no}?sekme=belgeler`}><DosyaNo no={d.file_no} /></Link></>}>
      <a className="btn" href={`/belge/${d.id}`} target="_blank" rel="noopener">Belgeyi aç</a><a className="btn" href={`/belge/${d.id}?indir=1`}>İndir</a><SilBtn id={d.id} name={d.original_name} back={`/belgeler/${d.id}`} others={(d.item_models as string[]).length > 1 ? d.item_models as string[] : []} geri={!!d.deleted_at} /></PageHead>
    {/^image\//.test(d.mime) && <div className="card" style={{ marginBottom: 16, textAlign: 'center' }}><a href={`/belge/${d.id}`} target="_blank" rel="noopener noreferrer"><img src={`/belge/${d.id}`} alt={d.original_name} style={{ maxWidth: '100%', maxHeight: 460 }} /></a></div>}
    <div className="g2" style={{ gridTemplateColumns: 'minmax(0,1.6fr) minmax(0,1fr)' }}>
      <div className="card"><h2>Yapay zekânın okuduğu bilgiler {d.ai_data?._duzeltildi && <span className="pill w">Elle düzeltildi</span>}</h2>
        {d.ai_status === 'okundu' && d.ai_data ? <><p className="sml muted" style={{ marginTop: -6 }}>Yanlış okunan bir değer varsa düzeltip kaydedin; karşılaştırmalar düzeltilmiş değerle yapılır ve düzeltme işlem kaydına yazılır.</p><ExtractEditor id={d.id} data={d.ai_data} /></>
          : d.ai_status === 'hata' ? <div className="amsg e">Okunamadı: {d.ai_error}</div>
          : d.ai_status === 'desteklenmiyor' ? (d.mime === 'application/vnd.ms-excel' || d.mime === 'application/msword'
            ? <p className="msg w" style={{ margin: 0 }}>Bu dosya eski Office biçiminde ({d.mime === 'application/msword' ? '.doc' : '.xls'}); yapay zekâ bu biçimi okuyamıyor. Dosyayı Excel/Word’de açıp <b>Farklı Kaydet → {d.mime === 'application/msword' ? 'PDF' : 'Excel Çalışma Kitabı (.xlsx)'}</b> ile kaydedin ve yeniden yükleyin.</p>
            : <p className="muted">Bu belge türü yalnızca arşivlenir.</p>) : <p className="muted">Okuma bekleniyor.</p>}
        {d.ai_status === 'okunuyor' && Date.now() - new Date(d.ai_read_at ?? d.uploaded_at).getTime() > 300_000 && <div className="amsg e">Okuma yarıda kalmış. “Yeniden oku” deyin.</div>}
        {(d.ai_status !== 'desteklenmiyor') && <div style={{ marginTop: 14 }}><ActionForm action={rereadDoc} confirm={d.ai_status === 'okundu' ? 'Yeniden okunursa elle yapılan düzeltmeler silinir. Devam edilsin mi?' : undefined}><input type="hidden" name="id" value={d.id} /><button className="btn">Yeniden oku</button></ActionForm></div>}
      </div>
      {d.doc_type === 'UB' && d.ai_status === 'okundu' && <div className="card" style={{ gridColumn: '1 / -1', order: -1 }}>
        <h2>Önceki onaylı uygunluk beyanıyla karşılaştırma {d.approved_at && <span className="pill ok">Onaylı referans</span>}</h2>
        <DocCompareView c={cmp} showDoc={false} />
        <div style={{ marginTop: 12 }}>{d.approved_at
          ? <ActionForm action={unapproveDoc}><input type="hidden" name="id" value={d.id} /><button className="btn">Onaylı referans işaretini kaldır</button></ActionForm>
          : <ActionForm action={approveDoc} confirm="Bu beyanı inceledim ve doğru. Aynı model(ler) için gelecek yeni uygunluk beyanları bununla karşılaştırılsın mı?"><input type="hidden" name="id" value={d.id} /><button className="btn p">Onaylı referans olarak işaretle</button></ActionForm>}</div>
      </div>}
      <div className="card"><h2>Belge bilgileri</h2><dl className="kv">
        <dt>Dosya adı</dt><dd style={{ overflowWrap: 'anywhere' }}>{d.original_name}</dd><dt>Tür</dt><dd>{d.mime}</dd><dt>Boyut</dt><dd>{fmtNum(Number(d.size_bytes) / 1024)} KB</dd>
        <dt>Yüklenme</dt><dd>{new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Istanbul' }).format(d.uploaded_at)}</dd>
        <dt>Kaynak</dt><dd>{d.source === 'imza_linki' ? 'Fabrika linki' : d.source === 'taslak' ? 'İmzasız taslak (elle yüklendi)' : String(d.source_path ?? '').startsWith('istenen:') ? 'Yükleme' : d.source !== 'aktarim' && d.source_path ? d.source_path : d.source === 'aktarim' ? `Eski kayıt aktarımı${d.source_path ? ' · ' + d.source_path : ''}` : 'Yükleme'}</dd>
        <dt>Parmak izi</dt><dd className="sml" style={{ overflowWrap: 'anywhere' }}>{d.sha256}</dd>
        <dt>Okuyan</dt><dd>{d.ai_model ?? '—'}{d.ai_confidence != null && ` · güven %${Math.round(Number(d.ai_confidence) * 100)}`}</dd></dl>
        {kalem.length > 0 && <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--ln)' }}><b className="sml">Bu belge hangi kalem için?</b>
          <p className="sml muted" style={{ margin: '2px 0 8px' }}>Seçim yapmazsanız belgede okunan modele göre eşleşir.</p>
          <ActionForm action={setDocModels} submit="Kaydet"><input type="hidden" name="id" value={d.id} />
            {kalem.map(k => <label key={k.model} className="sml" style={{ display: 'flex', gap: 8, padding: '3px 0' }}><input type="checkbox" name="m" value={k.model} defaultChecked={(d.item_models as string[]).includes(k.model)} /><span><b>{k.model}</b> {k.description}</span></label>)}
            {d.doc_type === 'ET' && <select className="fi" name="kind" defaultValue={d.label_kind ?? ''} aria-label="Etiket türü" style={{ marginTop: 8 }}><option value="">Etiket türü: okunana göre</option><option value="urun">Ürün etiketi</option><option value="koli">Koli etiketi</option></select>}</ActionForm></div>}
        {!d.deleted_at && <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--ln)' }}><b className="sml">Belge türünü değiştir</b>
          <p className="sml muted" style={{ margin: '2px 0 8px' }}>Yanlış satıra yüklendiyse doğru türü seçin; belge yeni türe göre yeniden okunur.</p>
          <ActionForm action={changeDocType} confirm="Belge türü değiştirilip yeniden okunsun mu? Elle yapılan düzeltmeler ve onay işareti silinir.">
            <input type="hidden" name="id" value={d.id} />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><select className="fi" name="type" defaultValue={d.doc_type} aria-label="Belge türü" style={{ flex: '1 1 200px' }}>{DOC_TYPES.map(t => <option key={t.code} value={t.code}>{t.label}</option>)}</select><button className="btn">Değiştir</button></div>
          </ActionForm></div>}
        {d.ai_data?.notes && <div className="amsg o" style={{ marginTop: 12 }}>Yapay zekâ notu: {String(d.ai_data.notes)}</div>}
        {aiProvider() === 'mock' && <p className="note">Sistem şu an test modunda: yalnızca örnek belgeler okunur.</p>}
      </div>
    </div>
  </>);
}
