import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { loadFile } from '@/lib/files';
import { analyze } from '@/lib/analysis';
import { STATUS, CUSTOMS, docType, landedCost, costInput, costCat, fmtUsd, fmtTry, fmtNum, fmtDate, num } from '@/lib/domain';
import PrintButton from './PrintButton';

export default async function Page({ params }: { params: Promise<{ no: string }> }) {
  await requireUser('dosya');
  const { no } = await params;
  const d = await loadFile(no);
  if (!d) notFound();
  const { f, items, docs, payments, cost, decisions, total, missing } = d;
  const A = analyze(f, items, docs, payments, decisions);
  const c: Record<string, any> = cost ?? {};
  const r = landedCost(items.map(i => ({ model: i.model, qty: num(i.qty), unit_price: num(i.unit_price), unit_weight_kg: num(i.unit_weight_kg) || num(i.prod_kg) })),
    costInput(c));
  return (<div style={{ maxWidth: 900, margin: '0 auto', padding: 28, background: '#fff', minHeight: '100vh' }}>
    <div className="noprint" style={{ marginBottom: 16 }}><PrintButton /></div>
    <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '3px solid #d0101a', paddingBottom: 10, marginBottom: 16 }}>
      <div><div className="logo-print"><img src="/msy-logo.png" alt="MSY Professional" width={900} height={271} /></div><div className="sml muted" style={{ marginTop: 6 }}>İthalat dosya raporu</div></div>
      <div style={{ textAlign: 'right' }}><h1 style={{ fontSize: 24 }}>{no}</h1><div className="sml">{fmtDate(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date()))}</div></div></div>
    <dl className="kv"><dt>Konu</dt><dd>{f.title}</dd><dt>Tedarikçi</dt><dd>{f.supplier_name}</dd><dt>Durum</dt><dd>{STATUS[f.status]} · Gümrük: {CUSTOMS[f.customs_stage]}</dd>
      <dt>Proforma</dt><dd>{f.pi_no ?? '—'} · {fmtDate(f.pi_date)}</dd><dt>Sevkiyat</dt><dd>{f.container_type ?? '—'} {f.container_no ?? ''} · {f.pol ?? '?'} → {f.pod ?? '?'} · ETD {fmtDate(f.etd)} · ETA {fmtDate(f.eta)}</dd>
      <dt>Beyanname</dt><dd>{f.customs_decl_no ?? '—'} {f.customs_line ? '· ' + f.customs_line : ''}</dd></dl>
    <h2 style={{ margin: '20px 0 8px', fontSize: 16 }}>Kalemler ve geliş maliyeti</h2>
    <table className="t"><thead><tr><th>Model</th><th>GTİP</th><th className="n">Adet</th><th className="n">FOB birim</th><th className="n">Geliş / adet</th><th className="n">TL</th></tr></thead><tbody>
      {r.rows.map(x => <tr key={x.model}><td>{x.model}</td><td>{items.find(i => i.model === x.model)?.gtip ?? '—'}</td><td className="n">{fmtNum(x.qty)}</td><td className="n">{fmtUsd(x.unit_price, 2)}</td><td className="n">{fmtUsd(x.unit, 2)}</td><td className="n">{num(c.fx_rate) ? fmtTry(x.unitTry) : '—'}</td></tr>)}
      <tr><td colSpan={3}><b>Toplam</b></td><td className="n"><b>{fmtUsd(total, 2)}</b></td><td className="n"><b>{fmtUsd(r.total, 2)}</b></td><td className="n">{num(c.fx_rate) ? fmtTry(r.total * num(c.fx_rate)) : ''}</td></tr></tbody></table>
    {costInput(c).lines.length > 0 && <><h2 style={{ margin: '20px 0 8px', fontSize: 16 }}>Masraf kalemleri {num(c.fx_rate) ? <span className="sml muted">· kur {fmtNum(num(c.fx_rate), 4)}</span> : null}</h2>
    <table className="t"><thead><tr><th>Masraf</th><th>Açıklama</th><th className="n">Tutar</th><th>Maliyete</th></tr></thead><tbody>
      {costInput(c).lines.map((l, i) => <tr key={i}><td>{costCat(l.cat).label}</td><td>{l.desc}</td><td className="n">{l.cur === 'USD' ? fmtUsd(l.amount, 2) : fmtTry(l.amount)}</td><td>{l.include ? 'Dahil' : 'Dahil değil'}</td></tr>)}
      <tr><td colSpan={2}><b>Maliyete eklenen toplam</b></td><td className="n"><b>{fmtUsd(r.extra, 2)}</b></td><td></td></tr></tbody></table></>}
    <h2 style={{ margin: '20px 0 8px', fontSize: 16 }}>Ödemeler</h2>
    <table className="t"><tbody>{payments.map(p => <tr key={p.id}><td>{p.kind}</td><td className="n">{fmtUsd(p.amount, 2)}</td><td>Vade {fmtDate(p.due_date)}</td><td>{p.paid_at ? 'Ödendi ' + fmtDate(p.paid_at) : 'Bekliyor'}</td></tr>)}</tbody></table>
    <h2 style={{ margin: '20px 0 8px', fontSize: 16 }}>Belgeler ve kontroller</h2>
    <p className="sml">{docs.map(x => docType(x.doc_type)?.label).join(', ') || 'Belge yok'}{missing.length ? ` · Eksik: ${missing.map(x => x.label).join(', ')}` : ''}</p>
    <p className="sml">Belge tutarsızlığı: {A.bad.length} (karar bekleyen {A.open.length}) · Sertifika sorunu: {A.certBad.length} · Etiket sorunu: {A.labelBad.length}</p>
    {A.bad.map(b => <p key={b.key} className="sml">• {b.label}: {b.note} {A.dec.get(b.key) ? `(${A.dec.get(b.key)?.decision === 'kabul' ? 'kabul edildi' : 'tedarikçiye soruldu'})` : ''}</p>)}
  </div>);
}
