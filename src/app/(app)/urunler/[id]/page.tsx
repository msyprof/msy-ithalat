import DosyaNo from '@/components/DosyaNo';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { PageHead } from '@/components/ui';
import ProductForm from '../ProductForm';
import GtipPanel from '@/components/GtipPanel';
import { dotted } from '@/lib/tariff-parse';
import { fmtUsd, fmtNum, fmtDate } from '@/lib/domain';
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireUser('urun');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [p] = await sql`select * from products where id = ${id}`;
  if (!p) notFound();
  const sup = await sql<{ id: string; short_name: string }[]>`select id, short_name from suppliers order by short_name`;
  const hist = await sql`select f.file_no, f.pi_date, i.qty, i.unit_price from import_items i join import_files f on f.id = i.file_id where lower(i.model) = lower(${p.model}) order by f.pi_date desc nulls last`;
  const checks = await sql`select c.*, v.name as vname from gtip_checks c left join tariff_versions v on v.id = c.version_id where lower(c.model) = lower(${p.model}) order by c.checked_at desc limit 10`;
  const [appr] = p.gtip_check_id ? await sql`select c.*, v.name as vname from gtip_checks c left join tariff_versions v on v.id = c.version_id where c.id = ${p.gtip_check_id}` : [];
  const RES: Record<string, string> = { uyumlu: 'Uyumlu', uyumsuz: 'Uyumsuz', oneri: 'Öneri', eksik_bilgi: 'Bilgi eksik', bulunamadi: 'Kod cetvelde yok' };
  return (<>
    <PageHead title={p.model} sub={p.description}><Link className="btn" href="/urunler">← Ürünler</Link></PageHead>
    <div className="card" style={{ marginBottom: 16 }}><h2>Fiyat geçmişi</h2><div className="scroll"><table className="t"><thead><tr><th>Dosya</th><th>Proforma tarihi</th><th className="n">Adet</th><th className="n">Birim fiyat</th></tr></thead><tbody>
      {hist.map(h => <tr key={h.file_no}><td><Link className="rowlink" href={`/dosyalar/${h.file_no}`}><DosyaNo no={h.file_no} alt /></Link></td><td>{fmtDate(h.pi_date)}</td><td className="n">{fmtNum(h.qty)}</td><td className="n">{fmtUsd(h.unit_price, 2)}</td></tr>)}
      {!hist.length && <tr><td colSpan={4} className="muted">Bu model henüz bir ithalat dosyasında yok.</td></tr>}
    </tbody></table></div></div>
    <div className="card" id="gtip-kontrol" style={{ marginBottom: 16 }}><h2><span>GTİP kontrolü</span>{p.gtip_approved_at ? <span className="pill ok">Onaylı · {p.gtip}</span> : appr?.decision === 'kendi_kodu' ? <span className="pill w">Kullanıcı kodu · {p.gtip}</span> : <span className="pill w">{p.gtip ? `Onaylanmamış · ${p.gtip}` : 'GTİP yok'}</span>}</h2>
      {appr && <p className="sml" style={{ marginTop: -4 }}>Son karar: {new Date(appr.decided_at).toLocaleString('tr-TR')} · {appr.vname}{appr.decision_note ? ` · Gerekçe: ${appr.decision_note}` : ''}</p>}
      <GtipPanel model={p.model} name={p.description} brand={p.brand ?? ''} specs={p.specs ?? ''} userCode={String(p.gtip ?? '').replace(/\D/g, '')} />
      {checks.length > 0 && <details style={{ marginTop: 12 }}><summary className="sml" style={{ cursor: 'pointer', fontWeight: 600 }}>Kontrol geçmişi ({checks.length})</summary><div className="scroll"><table className="t"><thead><tr><th>Tarih</th><th>Girilen</th><th>Sonuç</th><th>Karar</th><th>Cetvel</th></tr></thead><tbody>
        {checks.map(c => <tr key={c.id}><td className="sml"><Link className="rowlink" href={`/gumruk/kontrol/${c.id}`}>{new Date(c.checked_at).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}</Link></td><td className="mono">{c.user_code ? dotted(c.user_code) : '—'}</td><td>{RES[c.result] ?? c.result}{c.suggested_code && c.suggested_code !== c.user_code ? <div className="sml mono">Öneri: {dotted(c.suggested_code)}</div> : null}</td><td>{c.decision ? `${c.decision === 'onaylandi' ? 'Onaylandı' : 'Kendi kodu'}: ${dotted(c.decision_code)}` : '—'}</td><td className="sml">{c.vname}</td></tr>)}
      </tbody></table></div></details>}
    </div>
    <div className="card"><h2>Ürün bilgileri</h2><ProductForm p={p as never} suppliers={sup} /></div>
  </>);
}
