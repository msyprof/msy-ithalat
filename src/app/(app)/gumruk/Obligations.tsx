'use client';
import { useEffect, useRef, useState, useTransition } from 'react';
import { measuresCheck, researchObligations, startObligationsJob, ugdCheck } from './actions';
import LabelSample, { CartonSample } from '@/components/LabelSample';
const onCarton = (w: string) => /koli|ambalaj|dış/.test(w.toLocaleLowerCase('tr'));
const onProduct = (w: string) => /ürün/.test(w.toLocaleLowerCase('tr')) || !/koli|ambalaj|dış|kılavuz/.test(w.toLocaleLowerCase('tr'));
import { waitJob } from '@/lib/job-client';

type R = NonNullable<Awaited<ReturnType<typeof researchObligations>>['ok']>; // aynı yapı arka plan işinden de döner
const expired = (d: string) => { const m = d.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/); return !!m && new Date(+m[3], +m[2] - 1, +m[1]).getTime() < Date.now(); };
const ST = { zorunlu: ['r', 'Zorunlu'], kontrol: ['w', 'Kontrol edilmeli'], yok: ['n', 'Uygulanmıyor'] } as const;

/** GTİP'in tabi olduğu belge ve denetimler: resmî sitelerde araştırılır, kaynaklarıyla gösterilir. */
export default function Obligations({ code, name, specs, model = '', brand = '' }: { code: string; name: string; specs: string; model?: string; brand?: string }) {
  const [r, setR] = useState<R | null>(null); const [err, setErr] = useState(''); const [pending, start] = useTransition(); const [sec, setSec] = useState(0);
  const ran = useRef('');
  type U = NonNullable<Awaited<ReturnType<typeof ugdCheck>>['ok']>;
  const [ugd, setUgd] = useState<U | null>(null);
  type MS = NonNullable<Awaited<ReturnType<typeof measuresCheck>>['ok']>;
  const [ms, setMs] = useState<MS | null>(null);
  useEffect(() => { let on = true; measuresCheck(code).then(x => { if (on && x.ok) setMs(x.ok); }).catch(() => null); return () => { on = false; }; }, [code]);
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
    {ugd?.stale && <div className="amsg w" style={{ maxWidth: 'none' }}>{ugd.stale}</div>}
    {ugd && ugd.loaded > 0 && (ugd.hits.length ? <div className="gres bad" style={{ marginTop: 6 }}>
      <h3>TAREKS ürün güvenliği denetimi: ZORUNLU</h3>
      {ugd.hits.map(h => <div key={h.teblig + (h.ek ?? '')} className="sml" style={{ marginTop: 4 }}><b>ÜGD {h.teblig}</b> · {h.name}{h.ek ? ` · ${h.ek}` : ''}{h.teblig === '2026/32' && /2\/A/.test(h.ek ?? '') ? ' · ithalattan önce İthalat Denetim Ön İzni gerekir' : ''}{h.ex ? ' · “ex” kaydı: yalnız tebliğdeki tanıma uyan ürünler kapsamda' : ''}<br />Denetim birimi: {h.birim ?? '—'} · Listedeki kayıt: <span className="mono">{h.listed}</span>{h.url ? <> · <a href={h.url} target="_blank" rel="noopener noreferrer">Resmî Gazete</a></> : null}</div>)}
      <p className="sml" style={{ marginBottom: 0 }}>{ugd.hits.some(h => /\/15$/.test(h.teblig)) ? 'Akü ithalatı için firmanızın Çevre Uyum İzni olmalı; akredite laboratuvar raporu istenir. ' : ''}İthalattan önce TAREKS'te başvuru yapılır; gümrük beyannamesine TAREKS referans numarası yazılır.</p></div>
      : ugd.near.length ? <div className="gres w" style={{ marginTop: 6 }}><h3>TAREKS ürün güvenliği denetimi: müşavire teyit ettirin</h3><p className="sml" style={{ margin: 0 }}>Bu GTİP listelerde bulunamadı, ancak tebliğ eklerinde okunamayan yakın bir kayıt var ({ugd.near.join(', ')}). Bu kaydın sizin ürününüzü kapsayıp kapsamadığını müşavirinize sorun.</p></div>
      : <div className={'gres ' + (ugd.stale ? 'w' : 'ok')} style={{ marginTop: 6 }}><h3>TAREKS ürün güvenliği denetimi: {ugd.stale ? 'listede yok, teyit ettirin' : 'GEREKMEZ'}</h3><p className="sml" style={{ margin: 0 }}>Bu GTİP, sistemdeki {ugd.loaded} ürün güvenliği ve denetimi tebliğinin hiçbirinin GTİP listesinde yok (resmî tebliğ eklerinden kontrol edildi). Yıl içindeki değişiklik tebliğleri bu kontrole dahil değildir; Ekonomik radar bunları uyarı olarak gösterir.</p></div>)}
    {ms && ms.loaded > 0 && <div className="ob-grid">
      {ms.damping.length ? <div className="gres bad"><h3>Damping (Çin menşei): VAR</h3>{ms.damping.map((m, i) => <div key={i} className="sml" style={{ marginTop: 4 }}><b>{m.name}</b> · Tebliğ {m.ref} · önlem <b>{m.rate}</b>{m.ends ? ` · süre dolumu ${m.ends}` : ''}{m.ends && expired(m.ends) ? <div className="muted">Normal süre dolmuş görünüyor ancak Bakanlık listesinde (26.11.2026) hâlâ yürürlükte; nihai gözden geçirme sürdüğü için önlem uygulanmaya devam eder.</div> : null}{m.note ? <div className="muted">{m.note}</div> : null}</div>)}<p className="sml" style={{ marginBottom: 0 }}>Tutar fizibiliteye otomatik eklendi. Üreticinize özel (daha düşük) oran varsa tebliğdeki firma listesine bakın.</p></div>
        : <div className="gres ok"><h3>Damping (Çin menşei): YOK</h3><p className="sml" style={{ margin: 0 }}>Ticaret Bakanlığı yürürlükteki damping ve sübvansiyon önlemleri listesinde bu GTİP için Çin menşeli önlem yok.</p></div>}
      {ms.korunma.length ? <div className="gres bad"><h3>Korunma önlemi: VAR</h3>{ms.korunma.map((m, i) => <div key={i} className="sml" style={{ marginTop: 4 }}><b>{m.name}</b> ({m.country}) · {m.rate}</div>)}</div>
        : <div className="gres ok"><h3>Korunma önlemi: YOK</h3><p className="sml" style={{ margin: 0 }}>Yürürlükteki korunma önlemleri listesinde yok.</p></div>}
      {ms.gozetim.length ? <div className="gres w"><h3>Gözetim: VAR (birim kıymete bağlı)</h3>{ms.gozetim.map((m, i) => <div key={i} className="sml" style={{ marginTop: 4 }}><b>Tebliğ {m.ref}</b> · {m.name} · eşik <b>{m.rate ?? '—'} USD/{m.unit ?? '?'}</b> (brüt){m.url ? <> · <a href={m.url} target="_blank" rel="noopener noreferrer">Tebliğ</a></> : null}</div>)}<p className="sml" style={{ marginBottom: 0 }}>CIF birim kıymetiniz eşiğin altındaysa gözetim belgesi gerekir. Fizibilitede fiyatınızla otomatik karşılaştırılır.</p></div>
        : <div className="gres ok"><h3>Gözetim: YOK</h3><p className="sml" style={{ margin: 0 }}>Yürürlükteki gözetim tebliğlerinin hiçbirinde bu GTİP yok.</p></div>}
      {ms.olcu.length ? <div className="gres bad"><h3>Ölçü aletleri ithalat denetimi: VAR</h3>{ms.olcu.map((m, i) => <div key={i} className="sml" style={{ marginTop: 4 }}><b>{m.name}</b></div>)}<p className="sml" style={{ marginBottom: 0 }}>Sanayi ve Teknoloji Bakanlığı denetimi (ÖSGM/2011-6): tip onayı veya AB tip inceleme belgesi ve metrolojik işaretler (CE + M) aranır.</p></div>
        : ms.olcuNear.length ? <div className="gres w"><h3>Ölçü aletleri denetimi: müşavire teyit ettirin</h3><p className="sml" style={{ margin: 0 }}>Yakın kodlar listede: {ms.olcuNear.join(', ')}. Liste 2011 tarife cetveline göre yayımlandı.</p></div>
        : <div className="gres ok"><h3>Ölçü aletleri denetimi: YOK</h3><p className="sml" style={{ margin: 0 }}>Ölçü aletleri ithalat denetimi listesinde yok.</p></div>}
    </div>}
    <p className="sml muted" style={{ marginTop: 6 }}>Diğer yükümlülükler: Yapay zekâ yalnızca resmî sitelerde (Resmî Gazete, Ticaret Bakanlığı, TSE, mevzuat.gov.tr) arama yapar. Aynı GTİP için sonuç 30 gün saklanır. Son karar müşavirinizindir.</p>
    {pending && !r && <p className="sml">Resmî kaynaklar araştırılıyor… (30–60 saniye sürebilir)</p>}
    {err && <div className="amsg e" role="alert">{err}</div>}
    {r && <>
      {r.summary && <p className="sml" style={{ margin: '6px 0' }}>{r.summary}</p>}
      <div className="scroll"><table className="t"><thead><tr><th>Yükümlülük</th><th>Ne gerekiyor</th><th>Kaynak</th></tr></thead><tbody>
        {r.items.map((x, i) => <tr key={i}><td><b>{x.title}</b><div><span className={`pill ${ST[x.status][0]}`}>{ST[x.status][1]}</span></div></td><td className="sml">{x.detail}</td><td className="sml">{x.url ? <a href={x.url} target="_blank" rel="noopener noreferrer">{x.source || 'Kaynak'}</a> : x.source}</td></tr>)}
        {!r.items.length && <tr><td colSpan={3} className="muted sml">Yükümlülük bulunamadı.</td></tr>}
      </tbody></table></div>
      {r.extra && (r.extra.regulations.length > 0 || r.extra.standards.length > 0) && <div style={{ marginTop: 14 }}>
        <h3 style={{ fontSize: 15, margin: '0 0 4px' }}>Uygunluk beyanında (Declaration of Conformity) olması gerekenler</h3>
        {r.extra.regulations.length > 0 && <p className="sml" style={{ margin: '2px 0 6px' }}><b>Yönetmelikler / direktifler:</b> {r.extra.regulations.join(' · ')}</p>}
        {r.extra.standards.length > 0 && <div className="scroll"><table className="t"><thead><tr><th>Standart</th><th>Konusu</th><th>Yönetmelik</th></tr></thead><tbody>
          {r.extra.standards.map((x, i) => <tr key={i}><td className="mono" style={{ whiteSpace: 'nowrap' }}><b>{x.code}</b></td><td className="sml">{x.title}{x.note ? <div className="muted">{x.note}</div> : null}</td><td className="sml">{x.regulation}</td></tr>)}
        </tbody></table></div>}
        <p className="sml muted" style={{ margin: '4px 0 0' }}>Tedarikçinin beyanında bu standartlar ve güncel yılları yazmalı; test raporları aynı standartlara göre olmalı.</p>
      </div>}
      {r.extra?.label && <div style={{ marginTop: 14 }}>
        <h3 style={{ fontSize: 15, margin: '0 0 4px' }}>Etiket gereksinimleri: {r.extra.label.required ? <span className="pill r">Zorunlu</span> : <span className="pill n">Zorunlu değil</span>}</h3>
        {r.extra.label.notes && <p className="sml" style={{ margin: '2px 0 6px' }}>{r.extra.label.notes}</p>}
        {r.extra.label.marks.length > 0 && <p className="sml" style={{ margin: '2px 0 6px' }}><b>İşaretler:</b> {r.extra.label.marks.join(' · ')}</p>}
        {([['Ürünün üzerinde (ürün etiketi / plaka)', r.extra.label.fields.filter(x => onProduct(x.where))], ['Koli (dış ambalaj) üzerinde', r.extra.label.fields.filter(x => onCarton(x.where))], ['Kullanım kılavuzunda', r.extra.label.fields.filter(x => /kılavuz/.test(x.where.toLocaleLowerCase('tr')) && !onCarton(x.where))]] as const).filter(([, l]) => l.length).map(([h, l]) => <div key={h} style={{ marginTop: 8 }}><h4 style={{ margin: '0 0 4px', fontSize: 13.5 }}>{h}</h4><div className="scroll"><table className="t"><thead><tr><th>Bilgi</th><th>Örnek</th><th>Dayanak</th></tr></thead><tbody>
          {l.map((x, i) => <tr key={i}><td className="sml"><b>{x.field}</b></td><td className="sml">{x.example}</td><td className="sml muted">{x.basis}</td></tr>)}
        </tbody></table></div></div>)}
        {r.extra.label.required && <div className="lbl2">
          <div><h3 style={{ fontSize: 14, margin: '12px 0 0' }}>Örnek ürün etiketi</h3><LabelSample label={{ ...r.extra.label, fields: r.extra.label.fields.filter(x => onProduct(x.where)) }} name={name} model={model} brand={brand} code={code.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/, '$1.$2.$3.$4.$5')} /></div>
          <div><h3 style={{ fontSize: 14, margin: '12px 0 0' }}>Örnek koli etiketi</h3><CartonSample label={r.extra.label} name={name} model={model} brand={brand} /></div>
        </div>}
      </div>}
      {r.sources.length > 0 && <details style={{ marginTop: 6 }}><summary className="sml" style={{ cursor: 'pointer' }}>Okunan resmî kaynaklar ({r.sources.length})</summary><ul className="sml">{r.sources.map(s => <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a></li>)}</ul></details>}
      <div className="sml muted">Araştırma tarihi: {new Date(r.at).toLocaleString('tr-TR')}{(r as { cached?: boolean }).cached ? ' (kayıtlı sonuç)' : ''}</div>
    </>}
  </div>);
}
