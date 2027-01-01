import DosyaNo from '@/components/DosyaNo';
import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { PageHead, Flow, StatusPill, Empty } from '@/components/ui';
import { CUSTOMS, fmtDate } from '@/lib/domain';
import TariffUpload from './TariffUpload';
import FreeGtip from './FreeGtip';
import OtoKart from './OtoKart';
import { dotted } from '@/lib/tariff-parse';
import { resolveAlert } from './actions';
const RES: Record<string, [string, string]> = { uyumlu: ['ok', 'Uyumlu'], uyumsuz: ['r', 'Uyumsuz'], oneri: ['w', 'Öneri'], eksik_bilgi: ['w', 'Bilgi eksik'], bulunamadi: ['r', 'Kod cetvelde yok'] };
const KIND: Record<string, string> = { kod_yok: 'Kod yeni cetvelde yok', tanim_degisti: 'Kodun tanımı değişti', eksik_hane: 'Kod 12 hane değil' };

export default async function Page({ searchParams }: { searchParams: Promise<{ tekrar?: string }> }) {
  const sp = await searchParams;
  const me = await requireUser('gumruk');
  const rows = await sql`select f.*, s.short_name, (select count(*)::int from import_items i where i.file_id = f.id and i.gtip is null) as no_gtip from import_files f join suppliers s on s.id = f.supplier_id where f.status >= 3 order by f.eta desc nulls last`;
  const [ver] = await sql`select v.*, u.full_name from tariff_versions v left join users u on u.id = v.loaded_by where v.is_active order by v.id desc limit 1`;
  const [pre] = sp.tekrar && /^[0-9a-f-]{36}$/.test(sp.tekrar) ? await sql`select model, input, user_code from gtip_checks where id = ${sp.tekrar}` : [];
  const prefill = pre ? { name: pre.input?.name ?? '', specs: pre.input?.specs ?? '', brand: pre.input?.brand ?? '', model: pre.model === 'SERBEST SORGU' ? (pre.input?.model ?? '') : pre.model, code: pre.user_code ?? '' } : undefined;
  const dsets = await sql`select kind, name, row_count, loaded_at from duty_sets where is_active`;
  const ds = (k: string) => dsets.find(d => d.kind === k);
  const alerts = await sql`select a.*, p.model, p.id as pid, v.name as vname from tariff_alerts a join products p on p.id = a.product_id join tariff_versions v on v.id = a.version_id where a.resolved_at is null order by a.created_at desc`;
  const checks = await sql`select c.*, v.name as vname, u.full_name from gtip_checks c left join tariff_versions v on v.id = c.version_id left join users u on u.id = c.checked_by order by c.checked_at desc limit 40`;
  const noCheck = await sql`select id, model, gtip from products where gtip_approved_at is null order by model`;
  const tariffCard = (<>
    <OtoKart admin={me.role === 'yonetici'} />
    <div className="card" style={{ marginBottom: 16 }}><h2><span>Resmî tarife cetveli</span>{ver ? <span className="pill ok">Yüklü</span> : <span className="pill r">Yüklenmedi</span>}</h2>
      {ver ? <dl className="kv"><dt>Sürüm</dt><dd>{ver.name}</dd><dt>Kaynak</dt><dd className="sml">{ver.source}</dd><dt>İçerik</dt><dd>{Number(ver.leaf_count).toLocaleString('tr-TR')} adet 12 haneli GTİP</dd><dt>Yüklenme</dt><dd>{new Date(ver.loaded_at).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' })} · {ver.full_name ?? '—'}</dd></dl>
        : <p className="sml" style={{ marginTop: 0 }}>GTİP kontrolünün çalışması için resmî cetvelin bir kez yüklenmesi gerekir. Her yıl yeni cetvel yayınlandığında (genellikle 30–31 Aralık) yenisini yükleyin; kayıtlı ürünler otomatik yeniden kontrol edilir.</p>}
      <TariffUpload kind="tgtc" startOpen={!ver} label={ver ? 'Yeni yılın cetvelini yükle' : 'Yükleme adımları'} suggest={`${new Date().getMonth() === 11 && new Date().getDate() >= 25 ? new Date().getFullYear() + 1 : new Date().getFullYear()} TGTC`} />
    </div>
    <div className="card" style={{ marginBottom: 16 }}><h2><span>Vergi oranı tabloları (Çin = Diğer Ülkeler)</span>{ds('rejim') && ds('igv') ? <span className="pill ok">Yüklü</span> : <span className="pill w">Eksik</span>}</h2>
      <p className="sml muted" style={{ marginTop: -4 }}>Maliyet fizibilitesindeki gümrük vergisi ve ilave gümrük vergisi oranları bu resmî tablolardan alınır. Bakanlık tabloları yıl içinde günceller; sistem yenisini kendiliğinden yükler. Gerekirse elle de yükleyebilirsiniz.</p>
      {(['rejim', 'igv'] as const).map(k => { const d = ds(k); return <div key={k} style={{ borderTop: '1px solid var(--ln)', paddingTop: 8, marginTop: 8 }}>
        <div className="sml"><b>{k === 'rejim' ? 'Gümrük vergisi · İthalat Rejimi Kararı ekli listeler' : 'İlave gümrük vergisi · İGV Kararı tabloları'}</b>{d ? <> — {d.name} · {Number(d.row_count).toLocaleString('tr-TR')} GTİP · {new Date(d.loaded_at).toLocaleDateString('tr-TR')}</> : <span style={{ color: 'var(--rk)' }}> — yüklenmedi</span>}</div>
        <TariffUpload kind={k} startOpen={!d} label={d ? 'Yeni tablo yayınlandığında yükle' : 'Yükleme adımları'} suggest={k === 'rejim' ? `İthalat Rejimi ${new Date().getFullYear()}` : `İGV ${new Date().getFullYear()}`} /></div>; })}
    </div>
    {ver && <div className="card" style={{ marginBottom: 16 }}><h2 id="serbest">Serbest GTİP sorgulama ve konteyner maliyet fizibilitesi</h2><FreeGtip key={sp.tekrar ?? 'yeni'} prefill={prefill} /></div>}
    {alerts.length > 0 && <div className="card" style={{ marginBottom: 16, borderLeft: '4px solid var(--red)' }}><h2><span>Tarife değişikliği uyarıları</span><span className="pill r">{alerts.length}</span></h2>
      <p className="sml muted" style={{ marginTop: -4 }}>Hiçbir kod otomatik değiştirilmedi. Ürüne girip GTİP kontrolünü yeniden çalıştırın ve onaylayın.</p>
      <div className="scroll"><table className="t"><thead><tr><th>Ürün</th><th>Kayıtlı GTİP</th><th>Durum</th><th>Ayrıntı</th><th></th></tr></thead><tbody>
        {alerts.map(a => <tr key={a.id}><td><Link className="rowlink" href={`/urunler/${a.pid}#gtip-kontrol`}>{a.model}</Link></td><td className="mono">{dotted(a.code ?? '')}</td><td><span className="pill r">{KIND[a.kind] ?? a.kind}</span><div className="sml muted">{a.vname}</div></td>
          <td className="sml">{a.kind === 'kod_yok' ? (a.detail.candidates?.length ? 'Yakın kodlar: ' + a.detail.candidates.map((c: { code: string }) => dotted(c.code)).join(', ') : 'Yakın kod bulunamadı') : a.kind === 'tanim_degisti' ? <>Eski: {a.detail.old}<br />Yeni: {a.detail.new}</> : a.detail.note}</td>
          <td><form action={resolveAlert}><input type="hidden" name="id" value={a.id} /><button className="btn sm">Kapat</button></form></td></tr>)}
      </tbody></table></div></div>}
    {ver && noCheck.length > 0 && <div className="card" style={{ marginBottom: 16 }}><h2><span>GTİP'i onaylanmamış ürünler</span><span className="pill w">{noCheck.length}</span></h2>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{noCheck.map(p => <Link key={p.id} className="btn sm" href={`/urunler/${p.id}#gtip-kontrol`}>{p.model}{p.gtip ? ` · ${p.gtip}` : ' · GTİP yok'}</Link>)}</div></div>}
    <div className="card" style={{ marginBottom: 16 }}><h2><span>GTİP kontrol kayıtları</span><span className="sml muted" style={{ fontWeight: 400 }}>Bir kayda tıklayınca tüm ayrıntılarıyla açılır</span></h2>{!checks.length ? <p className="muted sml" style={{ margin: 0 }}>Henüz kontrol yapılmadı.</p> : <div className="scroll"><table className="t"><thead><tr><th>Tarih</th><th>Model</th><th>Girilen</th><th>Sonuç</th><th>Karar</th><th>Cetvel</th><th></th></tr></thead><tbody>
      {checks.map(c => <tr key={c.id}><td className="sml" style={{ whiteSpace: 'nowrap' }}><Link className="rowlink" href={`/gumruk/kontrol/${c.id}`}>{new Date(c.checked_at).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' })}</Link></td><td><Link className="rowlink" href={`/gumruk/kontrol/${c.id}`}><b>{c.model === 'SERBEST SORGU' ? (c.input?.name || 'Serbest sorgu') : c.model}</b></Link>{c.model === 'SERBEST SORGU' && <div className="sml muted">Serbest sorgu</div>}</td><td className="mono">{c.user_code ? dotted(c.user_code) : '—'}</td>
        <td><span className={`pill ${RES[c.result]?.[0] ?? 'n'}`}>{RES[c.result]?.[1] ?? c.result}</span>{c.suggested_code && c.suggested_code !== c.user_code ? <div className="sml mono">Öneri: {dotted(c.suggested_code)}</div> : null}</td>
        <td>{c.decision ? <><span className={`pill ${c.decision === 'onaylandi' ? 'ok' : 'w'}`}>{c.decision === 'onaylandi' ? 'Onaylandı' : 'Kendi kodu'}</span><div className="sml mono">{dotted(c.decision_code)}</div>{c.decision_note && <div className="sml muted">{c.decision_note}</div>}</> : <span className="pill n">Karar yok</span>}</td>
        <td className="sml">{c.vname ?? '—'}</td><td><Link className="btn sm" href={`/gumruk/kontrol/${c.id}`}>Aç</Link></td></tr>)}
    </tbody></table></div>}</div>
  </>);
  return (<>
    <PageHead title="Gümrük ve GTİP" sub="Müşavir sisteme girmez; beyanname ve masraf belgelerini siz yüklersiniz." />
    {tariffCard}
    <h2 style={{ fontSize: 17, margin: '6px 0 10px' }}>Gümrükteki dosyalar</h2>
    {!rows.length ? <div className="card"><Empty>Yolda veya gümrükte dosya yok.</Empty></div> : rows.map(f => (
      <div className="card" key={f.id} style={{ marginBottom: 12 }}><h2 style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}><Link href={`/dosyalar/${f.file_no}?sekme=gumruk`}><DosyaNo no={f.file_no} /> · {f.title}</Link><StatusPill s={f.status} /></h2>
        <Flow labels={CUSTOMS.slice(1)} current={f.customs_stage - 1} />
        <div className="sml muted">{f.short_name} · Varış: {f.pod ?? '—'} ({fmtDate(f.eta)}) · Beyanname: {f.customs_decl_no ?? '—'} · {f.customs_line ?? 'Hat bilgisi yok'}{f.no_gtip ? ` · ${f.no_gtip} kalemde GTİP eksik` : ''}</div></div>))}
  </>);
}
