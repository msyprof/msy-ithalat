import DosyaNo from '@/components/DosyaNo';
import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { PageHead, Empty } from '@/components/ui';
import { fmtUsd, fmtDate, daysUntil, num } from '@/lib/domain';

export default async function Page() {
  await requireUser('odeme');
  const pays = await sql`select p.*, f.file_no, f.title, f.deposit_pct, s.short_name, s.id as sid from payments p join import_files f on f.id = p.file_id join suppliers s on s.id = f.supplier_id order by p.due_date nulls last`;
  const sups = await sql`select id, short_name from suppliers order by short_name`;
  const open = pays.filter(p => !p.paid_at), done = pays.filter(p => p.paid_at).sort((a, b) => (a.paid_at < b.paid_at ? 1 : -1));
  const kind = (p: Record<string, any>) => p.kind === 'kapora' ? `Kapora %${Number(p.deposit_pct)}` : p.kind === 'bakiye' ? 'Bakiye' : 'Diğer';
  const row = (p: Record<string, any>) => { const dd = daysUntil(p.due_date); return <tr key={p.id}><td><Link className="rowlink" href={`/dosyalar/${p.file_no}?sekme=odemeler`}><DosyaNo no={p.file_no} alt /></Link><div className="sml muted">{p.title}</div></td><td>{p.short_name}</td><td>{kind(p)}</td><td className="n">{fmtUsd(p.amount, 2)}</td><td>{fmtDate(p.due_date)}</td>
    <td>{p.paid_at ? <span className="pill ok">Ödendi · {fmtDate(p.paid_at)}</span> : dd == null ? <span className="pill n">Vade yok</span> : dd < 0 ? <span className="pill r">{-dd} gün gecikti</span> : <span className={'pill ' + (dd <= 5 ? 'r' : dd <= 10 ? 'w' : 'n')}>{dd} gün kaldı</span>}</td></tr>; };
  return (<>
    <PageHead title="Ödemeler" sub="Kural: proforma onaylanınca kapora, yüklemeden önce bakiye. Ana para birimi USD."><a className="btn" href="/rapor/odemeler">Excel için indir (CSV)</a></PageHead>
    <div className="kpis">{sups.slice(0, 3).map(s => <div className="kpi" key={s.id}><span>{s.short_name} · ödenecek</span><b>{fmtUsd(open.filter(p => p.sid === s.id).reduce((a, p) => a + num(p.amount), 0))}</b></div>)}
      <div className="kpi r"><span>Toplam ödenecek</span><b>{fmtUsd(open.reduce((a, p) => a + num(p.amount), 0))}</b><small>{open.length} ödeme</small></div></div>
    <div className="card" style={{ marginBottom: 16 }}><h2>Bekleyen ödemeler</h2>{!open.length ? <Empty>Bekleyen ödeme yok.</Empty> : <div className="scroll"><table className="t"><thead><tr><th>Dosya</th><th>Tedarikçi</th><th>Tür</th><th className="n">Tutar</th><th>Vade</th><th>Durum</th></tr></thead><tbody>{open.map(row)}</tbody></table></div>}</div>
    <div className="card"><h2>Yapılan ödemeler</h2>{!done.length ? <Empty>Kayıt yok.</Empty> : <div className="scroll"><table className="t"><thead><tr><th>Dosya</th><th>Tedarikçi</th><th>Tür</th><th className="n">Tutar</th><th>Vade</th><th>Durum</th></tr></thead><tbody>{done.map(row)}</tbody></table></div>}</div>
    <p className="note">Ödemeyi işaretlemek ve dekont bağlamak için ilgili dosyanın Ödemeler sekmesini kullanın.</p>
  </>);
}
