'use client';
import { useEffect, useRef, useState, useTransition } from 'react';
import { researchObligations, startObligationsJob, ugdCheck } from './actions';
import { waitJob } from '@/lib/job-client';

type R = NonNullable<Awaited<ReturnType<typeof researchObligations>>['ok']>; // aynı yapı arka plan işinden de döner
const ST = { zorunlu: ['r', 'Zorunlu'], kontrol: ['w', 'Kontrol edilmeli'], yok: ['n', 'Uygulanmıyor'] } as const;

/** GTİP'in tabi olduğu belge ve denetimler: resmî sitelerde araştırılır, kaynaklarıyla gösterilir. */
export default function Obligations({ code, name, specs }: { code: string; name: string; specs: string }) {
  const [r, setR] = useState<R | null>(null); const [err, setErr] = useState(''); const [pending, start] = useTransition(); const [sec, setSec] = useState(0);
  const ran = useRef('');
  type U = NonNullable<Awaited<ReturnType<typeof ugdCheck>>['ok']>;
  const [ugd, setUgd] = useState<U | null>(null);
  useEffect(() => { let on = true; ugdCheck(code).then(x => { if (on && x.ok) setUgd(x.ok); }).catch(() => null); return () => { on = false; }; }, [code]);
  const run = (fresh = false) => start(async () => {
    setErr(''); setSec(0);
    let s: Awaited<ReturnType<typeof startObligationsJob>>;
    try { s = await startObligationsJob(code, name, specs, fresh); } catch { setErr('Bağlantı kesildi. “Yeniden araştır” ile tekrar deneyin.'); return; }
    if (s.cached) { setR(s.cached); return; }
    if (s.error || !s.jobId) { setErr(s.error || 'Araştırma başlatılamadı.'); return; }
    const r = await waitJob<R>(s.jobId, setSec);
    if (r.error) setErr(r.error); else if (r.result) setR(r.result);
  });
  useEffect(() => { if (ran.current !== code) { ran.current = code; setR(null); run(); } }); // eslint-disable-line react-hooks/exhaustive-deps
  return (<div style={{ marginTop: 16 }}>
    <h3 style={{ fontSize: 15.5, margin: '0 0 4px', display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}><span>Tabi olduğu belgeler ve denetimler</span>
      <button type="button" className="btn sm" disabled={pending} onClick={() => run(true)}>{pending ? `Araştırılıyor… ${sec ? sec + ' sn' : ''}` : 'Yeniden araştır'}</button></h3>
    {ugd && ugd.loaded > 0 && (ugd.hits.length ? <div className="gres bad" style={{ marginTop: 6 }}>
      <h3>TAREKS ürün güvenliği denetimi: ZORUNLU</h3>
      {ugd.hits.map(h => <div key={h.teblig + (h.ek ?? '')} className="sml" style={{ marginTop: 4 }}><b>ÜGD {h.teblig}</b> · {h.name}{h.ek ? ` · ${h.ek}` : ''}{h.teblig === '2026/32' && /2\/A/.test(h.ek ?? '') ? ' · ithalattan önce İthalat Denetim Ön İzni gerekir' : ''}{h.ex ? ' · “ex” kaydı: yalnız tebliğdeki tanıma uyan ürünler kapsamda' : ''}<br />Denetim birimi: {h.birim ?? '—'} · Listedeki kayıt: <span className="mono">{h.listed}</span>{h.url ? <> · <a href={h.url} target="_blank" rel="noopener noreferrer">Resmî Gazete</a></> : null}</div>)}
      <p className="sml" style={{ marginBottom: 0 }}>İthalattan önce TAREKS'te başvuru yapılır; gümrük beyannamesine TAREKS referans numarası yazılır.</p></div>
      : ugd.near.length ? <div className="gres w" style={{ marginTop: 6 }}><h3>TAREKS ürün güvenliği denetimi: müşavire teyit ettirin</h3><p className="sml" style={{ margin: 0 }}>Bu GTİP listelerde bulunamadı, ancak tebliğ eklerinde okunamayan yakın bir kayıt var ({ugd.near.join(', ')}). Bu kaydın sizin ürününüzü kapsayıp kapsamadığını müşavirinize sorun.</p></div>
      : <div className="gres ok" style={{ marginTop: 6 }}><h3>TAREKS ürün güvenliği denetimi: GEREKMEZ</h3><p className="sml" style={{ margin: 0 }}>Bu GTİP, 2026 yılı {ugd.loaded} ürün güvenliği ve denetimi tebliğinin hiçbirinin GTİP listesinde yok (resmî tebliğ eklerinden kontrol edildi). Kaynak: 31.12.2025 tarihli Resmî Gazete; yıl içindeki değişiklik tebliğleri bu kontrole dahil değildir.</p></div>)}
    <p className="sml muted" style={{ marginTop: 6 }}>Diğer yükümlülükler: Yapay zekâ yalnızca resmî sitelerde (Resmî Gazete, Ticaret Bakanlığı, TSE, mevzuat.gov.tr) arama yapar. Aynı GTİP için sonuç 30 gün saklanır. Son karar müşavirinizindir.</p>
    {pending && !r && <p className="sml">Resmî kaynaklar araştırılıyor… (30–60 saniye sürebilir)</p>}
    {err && <div className="amsg e" role="alert">{err}</div>}
    {r && <>
      {r.summary && <p className="sml" style={{ margin: '6px 0' }}>{r.summary}</p>}
      <div className="scroll"><table className="t"><thead><tr><th>Yükümlülük</th><th>Ne gerekiyor</th><th>Kaynak</th></tr></thead><tbody>
        {r.items.map((x, i) => <tr key={i}><td><b>{x.title}</b><div><span className={`pill ${ST[x.status][0]}`}>{ST[x.status][1]}</span></div></td><td className="sml">{x.detail}</td><td className="sml">{x.url ? <a href={x.url} target="_blank" rel="noopener noreferrer">{x.source || 'Kaynak'}</a> : x.source}</td></tr>)}
        {!r.items.length && <tr><td colSpan={3} className="muted sml">Yükümlülük bulunamadı.</td></tr>}
      </tbody></table></div>
      {r.sources.length > 0 && <details style={{ marginTop: 6 }}><summary className="sml" style={{ cursor: 'pointer' }}>Okunan resmî kaynaklar ({r.sources.length})</summary><ul className="sml">{r.sources.map(s => <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a></li>)}</ul></details>}
      <div className="sml muted">Araştırma tarihi: {new Date(r.at).toLocaleString('tr-TR')}{(r as { cached?: boolean }).cached ? ' (kayıtlı sonuç)' : ''}</div>
    </>}
  </div>);
}
