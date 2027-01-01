import DosyaNo from '@/components/DosyaNo';
import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { PageHead, Empty } from '@/components/ui';
import { DOC_TYPES, docType, missingFor, fmtDate } from '@/lib/domain';

const AI: Record<string, [string, string]> = { bekliyor: ['w', 'Bekliyor'], okunuyor: ['w', 'Okunuyor'], okundu: ['ok', 'Okundu'], hata: ['r', 'Okunamadı'], desteklenmiyor: ['n', 'Arşivde'] };
export default async function Page({ searchParams }: { searchParams: Promise<{ tur?: string; q?: string }> }) {
  await requireUser('belge');
  const sp = await searchParams; const tur = DOC_TYPES.some(t => t.code === sp.tur) ? sp.tur! : ''; const q = String(sp.q ?? '').slice(0, 60);
  const like = '%' + q.replace(/[%_]/g, '') + '%';
  const docs = await sql`select d.id, d.doc_type, d.original_name, d.uploaded_at, d.ai_status, d.size_bytes, f.file_no from documents d join import_files f on f.id = d.file_id
    where d.deleted_at is null and ${tur ? sql`d.doc_type = ${tur}` : sql`true`} and ${q ? sql`(d.original_name ilike ${like} or f.file_no ilike ${like} or coalesce(f.pi_no,'') ilike ${like})` : sql`true`} order by d.uploaded_at desc limit 500`;
  const files = await sql`select f.file_no, f.title, f.status, array_remove(array_agg(distinct d.doc_type), null) as have from import_files f left join documents d on d.file_id = f.id and d.deleted_at is null group by f.id order by f.file_no desc`;
  const miss = files.map(f => ({ f, m: missingFor(f.status, new Set(f.have)) })).filter(x => x.m.length);
  return (<>
    <PageHead title="Belge arşivi" sub={`${docs.length} belge gösteriliyor`} />
    {miss.length > 0 && <div className="card" style={{ marginBottom: 16, borderLeft: '4px solid var(--red)' }}><h2>Eksik zorunlu belgeler</h2>
      {miss.map(({ f, m }) => <Link key={f.file_no} className="al r" href={`/dosyalar/${f.file_no}?sekme=belgeler`}><i /><div><b><DosyaNo no={f.file_no} /> · {f.title}</b><span>{m.map(x => x.label).join(', ')}</span></div></Link>)}</div>}
    <div className="card"><form className="fl"><input name="q" defaultValue={q} placeholder="Dosya adı veya dosya no" aria-label="Ara" /><select name="tur" defaultValue={tur} aria-label="Tür"><option value="">Tüm türler</option>{DOC_TYPES.map(t => <option key={t.code} value={t.code}>{t.label}</option>)}</select><button className="btn">Filtrele</button></form>
      {!docs.length ? <Empty>Belge yok.</Empty> : <div className="scroll"><table className="t"><thead><tr><th>Dosya</th><th>Belge türü</th><th>Dosya adı</th><th>Yüklenme</th><th>Yapay zekâ</th><th></th></tr></thead><tbody>
        {docs.map(d => <tr key={d.id}><td><Link className="rowlink" href={`/dosyalar/${d.file_no}?sekme=belgeler`}><DosyaNo no={d.file_no} alt /></Link></td><td>{docType(d.doc_type)?.label}</td><td className="sml" style={{ overflowWrap: 'anywhere' }}>{d.original_name}</td><td className="sml">{fmtDate(d.uploaded_at.toISOString())}</td>
          <td><span className={'pill ' + AI[d.ai_status][0]}>{AI[d.ai_status][1]}</span></td><td style={{ whiteSpace: 'nowrap' }}><a className="btn sm" href={`/belge/${d.id}`} target="_blank" rel="noopener">Aç</a> <Link className="btn sm" href={`/belgeler/${d.id}`}>Ayrıntı</Link></td></tr>)}
      </tbody></table></div>}</div>
  </>);
}
