'use client';
import { useState, useTransition } from 'react';
import GtipPanel from '@/components/GtipPanel';
import Feasibility from './Feasibility';
import Obligations from './Obligations';
import { startPhotoJob } from './actions';
import { waitJob } from '@/lib/job-client';
import type { GtipCheck } from '@/lib/gtip';

/** Fotoğrafı tarayıcıda küçültür (en uzun kenar 1400 px, JPEG). */
async function shrink(f: File): Promise<{ b64: string; mime: string }> {
  const img = await createImageBitmap(f); const k = Math.min(1, 1400 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/jpeg', 0.85); return { b64: url.split(',')[1], mime: 'image/jpeg' };
}

/** Ürün kaydı veya ithalat dosyası açmadan: GTİP + 1 konteyner maliyet fizibilitesi + yükümlülükler. Hiçbir ürüne yazılmaz. */
export default function FreeGtip({ prefill }: { prefill?: { name: string; model: string; code: string; specs: string; brand: string } }) {
  const [f, setF] = useState(prefill ?? { name: '', model: '', code: '', specs: '', brand: '' });
  const [run, setRun] = useState<{ k: number; name: string; model: string; code: string; specs: string; brand: string } | null>(null);
  const [code, setCode] = useState(''); const [checkId, setCheckId] = useState(''); const [img, setImg] = useState(''); const [msg, setMsg] = useState<{ e?: string; o?: string }>({});
  const [pending, start] = useTransition();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const onPhoto = (file?: File) => { if (!file) return; start(async () => {
    setMsg({}); try { const s = await shrink(file); setImg('data:image/jpeg;base64,' + s.b64);
      const st = await startPhotoJob(s.b64, s.mime);
      if (st.error || !st.jobId) { setMsg({ e: st.error || 'Fotoğraf gönderilemedi.' }); return; }
      const r = await waitJob<{ name: string; brand: string; model: string; specs: string; notes: string }>(st.jobId);
      if (r.error) setMsg({ e: r.error }); else { const x = r.result!; setF(o => ({ ...o, name: x.name || o.name, specs: x.specs || o.specs, brand: x.brand || o.brand, model: x.model || o.model })); setMsg({ o: `Fotoğraftan tanındı: ${x.name}${x.notes ? ` · Not: ${x.notes}` : ''}. Bilgileri kontrol edip “Sorgula”ya basın.` }); }
    } catch { setMsg({ e: 'Fotoğraf okunamadı.' }); } }); };
  const onResult = (c: GtipCheck) => { setCheckId(c.id); const k = c.result === 'uyumlu' ? c.user_code : c.result === 'eksik_bilgi' ? null : c.suggested_code; setCode(k && k.length === 12 ? k : ''); };
  return (<div>
    <div className="form-grid">
      <div className="full"><label htmlFor="fg-name">Ürün adı *</label><input id="fg-name" className="fi" value={f.name} onChange={set('name')} placeholder="ör. Akülü darbeli somun sıkma makinesi" /></div>
      <div className="full"><label htmlFor="fg-specs">Teknik özellikler</label><input id="fg-specs" className="fi" value={f.specs} onChange={set('specs')} placeholder="ör. 20 V Li-ion akülü, kömürsüz motor, 300 Nm" /></div>
      <div><label htmlFor="fg-model">Model (isteğe bağlı)</label><input id="fg-model" className="fi" value={f.model} onChange={set('model')} /></div>
      <div><label htmlFor="fg-code">Bildiğiniz GTİP (isteğe bağlı)</label><input id="fg-code" className="fi" inputMode="numeric" value={f.code} onChange={set('code')} placeholder="ör. 8467.29.51.00.00" /></div>
      <div><label htmlFor="fg-photo">Ürün fotoğrafı (isteğe bağlı)</label><input id="fg-photo" className="fi" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={e => onPhoto(e.target.files?.[0])} /></div>
    </div>
    {img && <img src={img} alt="Yüklenen ürün fotoğrafı" style={{ maxHeight: 140, borderRadius: 8, marginTop: 8, border: '1px solid var(--ln)' }} />}
    {pending && <p className="sml">Fotoğraf inceleniyor…</p>}
    {msg.e && <div className="amsg e" role="alert">{msg.e}</div>}{msg.o && <div className="amsg o" role="status">{msg.o}</div>}
    <div style={{ display: 'flex', gap: 8, marginTop: 10, alignItems: 'center', flexWrap: 'wrap' }}>
      <button type="button" className="btn k" disabled={!f.name.trim()} onClick={() => { setCode(''); setRun({ ...f, k: (run?.k ?? 0) + 1 }); }}>Sorgula</button>
      <span className="sml muted">Fotoğraf saklanmaz; yalnızca tanıma için yapay zekâya gönderilir. Serbest sorgu hiçbir ürüne kaydedilmez.</span>
    </div>
    {run && <div style={{ background: 'var(--bg)', borderRadius: 8, padding: '4px 12px 14px', marginTop: 10 }}>
      <GtipPanel key={run.k} free auto model={run.model.trim()} name={run.name.trim()} brand={run.brand} specs={run.specs} userCode={run.code.replace(/\D/g, '')} onResult={onResult} />
      {code ? <><Feasibility key={'f' + code + checkId} code={code} checkId={checkId} model={run.model} /><Obligations key={'o' + code} code={code} name={run.name} specs={run.specs} model={run.model} brand={run.brand ?? ''} /></>
        : <p className="sml muted" style={{ marginTop: 10 }}>GTİP belirlenince maliyet fizibilitesi ve yükümlülükler burada açılır.</p>}
    </div>}
  </div>);
}
