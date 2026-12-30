import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { loadFile } from '@/lib/files';
import { customsPack } from '@/lib/customs-docs';
import { trDate } from '@/lib/declaration';
import { fmtNum, fmtUsd, num, todayIst } from '@/lib/domain';
import PrintButton from './PrintButton';

/** Müşavire verilecek belge listesi ve sevkiyat özeti (yazdırılabilir). */
export default async function Page({ params }: { params: Promise<{ no: string }> }) {
  await requireUser('dosya');
  const { no } = await params; const d = await loadFile(no); if (!d) notFound();
  const P = await customsPack(d.f, d.items, d.docs, d.approvedCe, d.prodDirs);
  const [imp] = await sql`select value from app_settings where key = 'ithalatci'`;
  const I = (imp?.value ?? {}) as Record<string, string>;
  const f = d.f; const dt = P.drafts[0]?.draft.dates;
  const ST: Record<string, string> = { var: 'Ekte', eksik: 'EKSİK', hazirlanir: 'Taslak hazır, imza bekliyor', gerekmez: 'Gerekmez', kontrol: 'Gerekiyorsa' };
  const list = (steps: typeof P.gumruk) => <table className="pl-t"><thead><tr><th>#</th><th>Belge</th><th>Durum</th><th>Dosya</th></tr></thead><tbody>
    {steps.map(s => <tr key={s.no}><td>{s.no}</td><td><b>{s.title}</b><div className="pl-why">{s.why}</div></td><td>{ST[s.status]}</td><td>{s.docs.map(x => x.name).join(', ') || '—'}</td></tr>)}</tbody></table>;
  return (<div className="pl-page">
    <div className="no-print" style={{ marginBottom: 12 }}><PrintButton /></div>
    <div className="pl-doc">
      <div className="pl-h"><div><b>{I.unvan || 'MSY Professional'}</b><br />{I.adres}{I.tel ? <><br />Tel: {I.tel}</> : null}{I.eposta ? <> · {I.eposta}</> : null}</div><div style={{ textAlign: 'right' }}>Tarih: {trDate(todayIst())}<br />Dosya: <b>{no}</b></div></div>
      <h1>Gümrük müşavirine belge teslim listesi</h1>
      <table className="pl-k"><tbody>
        <tr><td>Tedarikçi</td><td>{f.supplier_name}</td><td>Teslim şekli</td><td>{f.incoterm ?? '—'}</td></tr>
        <tr><td>Konteyner</td><td>{f.container_type ?? '—'} · {f.container_no ?? '—'} · mühür {f.seal_no ?? '—'}</td><td>Gemi</td><td>{f.vessel ?? '—'}</td></tr>
        <tr><td>Yükleme → varış</td><td>{f.pol ?? '—'} → {f.pod ?? '—'}</td><td>ETD / ETA</td><td>{trDate(f.etd)} / {trDate(f.eta)}</td></tr>
        <tr><td>Fatura / çeki listesi</td><td>{trDate(dt?.ci)} / {trDate(dt?.pl)}</td><td>Konşimento</td><td>{trDate(dt?.bl)}</td></tr>
      </tbody></table>
      <h2>Kalemler</h2>
      <table className="pl-t"><thead><tr><th>Model</th><th>Tanım</th><th>GTİP</th><th className="n">Adet</th><th className="n">Tutar</th><th>TAREKS</th></tr></thead><tbody>
        {d.items.map(i => { const c = String(i.gtip ?? '').replace(/\D/g, ''); return <tr key={i.id}><td>{i.model}</td><td>{i.description}</td><td>{i.gtip ?? '—'}</td><td className="n">{fmtNum(num(i.qty))}</td><td className="n">{fmtUsd(num(i.qty) * num(i.unit_price), 2)}</td><td>{P.per[c]?.tareks.length ? P.per[c].tareks.join(', ') : '—'}</td></tr>; })}
        <tr><td colSpan={3}><b>Toplam</b></td><td className="n"><b>{fmtNum(d.items.reduce((s, i) => s + num(i.qty), 0))}</b></td><td className="n"><b>{fmtUsd(d.total, 2)}</b></td><td></td></tr>
      </tbody></table>
      {P.needTareks && <><h2>1. TSE (TAREKS) başvurusu</h2>{list(P.tse)}</>}
      {P.needBat && <><h2>{P.needTareks ? '2.' : '1.'} Akü denetimi (TAREKS, Ticaret Bakanlığı)</h2>{list(P.bat)}</>}
      <h2>{1 + Number(P.needTareks) + Number(P.needBat)}. Gümrük beyannamesi</h2>{list(P.gumruk)}
      {P.dateRows.some(r => r.status !== 'ok') && <><h2>Tarih notları</h2><ul>{P.dateRows.filter(r => r.status !== 'ok').map((r, i) => <li key={i}>{r.label}: {r.note}</li>)}</ul></>}
      <div className="pl-sign"><div>Teslim eden<br /><br />……………………</div><div>Teslim alan (müşavir)<br /><br />……………………</div></div>
    </div>
  </div>);
}
