'use client';
import { useEffect, useRef, useState, useTransition } from 'react';
import { startGtipJob, decideGtipAction } from '@/app/(app)/gumruk/actions';
import { waitJob } from '@/lib/job-client';
import type { GtipCheck } from '@/lib/gtip';

const dotted = (c: string | null | undefined) => { const d = String(c ?? '').replace(/\D/g, ''); return d.length === 12 ? d.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/, '$1.$2.$3.$4.$5') : d; };
const fitLabel = { yuksek: 'En uygun', orta: 'Olası', dusuk: 'Düşük olasılık' } as const;
export const RESULT_PILL: Record<string, [string, string]> = {
  uyumlu: ['ok', 'Uyumlu'], uyumsuz: ['r', 'Uyumsuz'], oneri: ['w', 'Öneri var'], eksik_bilgi: ['w', 'Bilgi eksik'], bulunamadi: ['r', 'Kod cetvelde yok'], onayli: ['ok', 'Onaylı'], ayni: ['ok', 'Aynı üründen alındı'], bulundu: ['ok', 'Bulundu'], benzer: ['w', 'Benzer ürün var'], bekle: ['w', 'Aynı ürün kontrol ediliyor'],
};

/** Tek ürün için GTİP kontrol paneli. Onay verilmeden hiçbir kod kaydedilmez. */
export default function GtipPanel({ model, name, brand: b0 = '', specs: s0 = '', userCode, auto, onResult, onApproved, onError, free }: {
  model: string; name: string; brand?: string; specs?: string; userCode: string; auto?: boolean; free?: boolean;
  onError?: () => void; onResult?: (c: GtipCheck) => void; onApproved?: (code: string) => void;
}) {
  const [brand, setBrand] = useState(b0); const [specs, setSpecs] = useState(s0);
  const [check, setCheck] = useState<GtipCheck | null>(null); const [err, setErr] = useState(''); const [ok, setOk] = useState('');
  const [own, setOwn] = useState(''); const [note, setNote] = useState(''); const [mode, setMode] = useState<'' | 'own' | 'keep'>('');
  const [pending, start] = useTransition(); const [sec, setSec] = useState(0);
  const ran = useRef(false);
  const run = (code = userCode, fresh = false) => start(async () => {
    setErr(''); setOk('');
    setSec(0);
    let s: Awaited<ReturnType<typeof startGtipJob>>;
    try { s = await startGtipJob({ model, name, brand, specs, userCode: code, saveSpecs: !free, free, fresh }); } catch { setErr('Bağlantı kesildi. Lütfen tekrar deneyin.'); onError?.(); return; }
    if (s.done) { setCheck(s.done); setMode(''); onResult?.(s.done); return; }
    if (s.error || !s.jobId) { setErr(s.error || 'İşlem başlatılamadı.'); onError?.(); return; }
    const r = await waitJob<GtipCheck>(s.jobId, setSec);
    if (r.error) { setErr(r.error); onError?.(); } else if (r.result) { setCheck(r.result); setMode(''); onResult?.(r.result); }
  });
  useEffect(() => { if (auto && !ran.current && (free || model.trim()) && name.trim()) { ran.current = true; run(); } }); // eslint-disable-line react-hooks/exhaustive-deps
  const decide = (decision: 'onaylandi' | 'kendi_kodu', code: string) => start(async () => {
    setErr('');
    let r: Awaited<ReturnType<typeof decideGtipAction>>;
    try { r = await decideGtipAction(check!.id, decision, code, note); } catch { setErr('Sunucu zamanında cevap vermedi veya bağlantı kesildi. Lütfen tekrar deneyin.'); return; }
    if (r.error) setErr(r.error); else { setOk(r.ok ?? ''); setCheck({ ...check!, decision, decision_code: code.replace(/\D/g, '') }); onApproved?.(r.code ?? dotted(code)); }
  });
  const c = check;
  return (<div className="gtip-panel">
    <div className="form-grid" style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))' }}>
      <div><label>Ürün</label><div className="sml"><b>{model || (free ? 'Serbest sorgu' : '—')}</b> · {name || <span style={{ color: 'var(--rk)' }}>ürün adı girilmedi</span>}</div></div>
      <div><label htmlFor={`gb-${model}`}>Marka</label><input id={`gb-${model}`} className="fi" value={brand} onChange={e => setBrand(e.target.value)} placeholder="ör. MSY Professional" /></div>
      <div><label>Girilen GTİP</label><div className="mono">{userCode ? dotted(userCode) : '—'}</div></div>
      <div className="full"><label htmlFor={`gs-${model}`}>Teknik özellikler</label><textarea id={`gs-${model}`} className="fi" rows={2} value={specs} onChange={e => setSpecs(e.target.value)} placeholder="ör. 52 cc benzinli iki zamanlı motor, 1,4 kW, sırt tipi, misina + bıçak" /></div>
    </div>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
      <button type="button" className="btn k" disabled={pending} onClick={() => run(userCode, !!c)}>{pending ? `Kontrol ediliyor… ${sec ? sec + ' sn' : ''}` : c ? 'Yeniden kontrol et' : 'GTİP kontrol et'}</button>
      <span className="sml muted" style={{ alignSelf: 'center' }}>Yapay zekâya yalnızca ürün adı, marka, model ve teknik özellikler gider.</span>
    </div>
    {err && <div className="amsg e" role="alert">{err}</div>}
    {ok && <div className="amsg o" role="status">{ok}</div>}
    {c && !c.decision && <div style={{ marginTop: 10 }}>
      {c.result === 'uyumlu' && <div className="gres ok"><h3>✓ GTİP kontrol edildi. Tarife açıklaması ve ürün bilgileri uyumlu.</h3><div className="sml"><b className="mono">{dotted(c.user_code)}</b> · {c.user_desc}</div>{c.reasoning && <p className="sml">{c.reasoning}</p>}
        {!free && <button type="button" className="btn p" disabled={pending} onClick={() => decide('onaylandi', c.user_code!)}>Onayla ve ürün kartına kaydet</button>}</div>}
      {(c.result === 'uyumsuz' || c.result === 'bulunamadi') && <div className="gres bad"><h3>⚠ GTİP UYUMSUZLUĞU TESPİT EDİLDİ</h3>
        <div className="sml"><b className="mono">{dotted(c.user_code)}</b> · {c.result === 'bulunamadi' ? (c.user_code && c.user_code.length !== 12 ? `Kod ${c.user_code.length} hane; beyan için 12 hane gerekir.` : 'Bu kod yüklü resmî tarife cetvelinde bulunamadı.') : c.user_desc}</div>{c.reasoning && <p className="sml">{c.reasoning}</p>}</div>}
      {c.result === 'oneri' && <div className="gres w"><h3>Önerilen GTİP: <span className="mono">{dotted(c.suggested_code)}</span></h3>{c.reasoning && <p className="sml">{c.reasoning}</p>}</div>}
      {c.result === 'eksik_bilgi' && <div className="gres w"><h3>Otomatik onay verilemiyor: teknik bilgi yetersiz</h3><p className="sml" style={{ margin: '4px 0' }}>{c.reasoning || 'Doğru alt pozisyonu seçmek için şu bilgiler gerekli:'}</p><ul className="sml" style={{ margin: 0 }}>{c.missing.map(m => <li key={m}>{m}</li>)}</ul><p className="sml muted" style={{ marginBottom: 0 }}>Bu bilgileri yukarıdaki “Teknik özellikler” kutusuna yazıp yeniden kontrol edin.</p></div>}
      {c.result !== 'eksik_bilgi' && c.result !== 'uyumlu' && c.alternatives.length > 0 && <><h3 style={{ fontSize: 14.5, margin: '10px 0 4px' }}>{c.result === 'oneri' ? 'Öneri ve alternatifler' : 'Alternatif kodlar'}</h3>
        {c.alternatives.map(a => <div className="galt" key={a.code}><div className="fl" style={{ justifyContent: 'space-between', margin: 0, alignItems: 'center' }}>
          <span><b className="mono">{dotted(a.code)}</b> <span className={`pill ${a.fit === 'yuksek' ? 'ok' : 'n'}`}>{fitLabel[a.fit] ?? a.fit}</span></span>
          {!free && <button type="button" className={`btn sm ${a.fit === 'yuksek' ? 'p' : ''}`} disabled={pending} onClick={() => decide('onaylandi', a.code)}>Bu kodu onayla</button>}</div>
          <div className="sml">{a.desc}</div>{a.reason && <div className="sml muted">{a.reason}</div>}</div>)}</>}
      {c.history.length > 0 && <div className="ghist"><b>Geçmiş kayıtlar (karşılaştırma için):</b> {c.history.map(h => `${dotted(h.code)} — ${h.source}${h.checked ? '' : ' (kontrol edilmemiş)'}`).join(' · ')}. Geçmiş kayıt tek başına doğruluk kanıtı sayılmaz.</div>}
      <div className="sml muted" style={{ marginTop: 6 }}>Kaynak: {c.version} · Kontrol: {new Date(c.checked_at).toLocaleString('tr-TR')}</div>
      {c.result !== 'eksik_bilgi' && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
        <button type="button" className="btn sm" onClick={() => setMode(mode === 'own' ? '' : 'own')}>Kendi kodumu kontrol ettir</button>
        {!free && c.user_code && c.result !== 'uyumlu' && <button type="button" className="btn sm" onClick={() => setMode(mode === 'keep' ? '' : 'keep')}>Kendi kodumda kalıyorum (gerekçeli)</button>}
      </div>}
      {mode === 'own' && <div className="fl" style={{ marginTop: 8 }}><input className="fi" style={{ maxWidth: 220 }} inputMode="numeric" placeholder="ör. 8467.89.00.90.00" value={own} onChange={e => setOwn(e.target.value)} aria-label="Kendi GTİP kodunuz" /><button type="button" className="btn k" disabled={pending} onClick={() => run(own)}>Kontrol et</button></div>}
      {mode === 'keep' && <div style={{ marginTop: 8 }}><label className="sml muted" htmlFor={`gn-${model}`}>Gerekçe (ör. müşavir teyidi, BTB kararı)</label><textarea id={`gn-${model}`} className="fi" rows={2} value={note} onChange={e => setNote(e.target.value)} />
        <button type="button" className="btn" style={{ marginTop: 6 }} disabled={pending} onClick={() => decide('kendi_kodu', c.user_code!)}>Gerekçeyle kaydet</button></div>}
    </div>}
    {c?.decision && <div className="gres ok" style={{ marginTop: 10 }}><h3>{c.decision === 'onaylandi' ? 'Onaylı GTİP' : 'Kaydedilen GTİP (kullanıcı gerekçesiyle)'}: <span className="mono">{dotted(c.decision_code)}</span></h3><div className="sml muted">Karar, kontrol kaydıyla birlikte saklandı.</div></div>}
  </div>);
}
