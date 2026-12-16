'use client';
import { useState } from 'react';
import GtipPanel from '@/components/GtipPanel';

/** Ürün kaydı veya ithalat dosyası açmadan herhangi bir ürünün GTİP'ini sorgular. Sonuç kayda geçer ama hiçbir ürüne yazılmaz. */
export default function FreeGtip() {
  const [f, setF] = useState({ name: '', model: '', code: '' }); const [run, setRun] = useState<typeof f & { k: number } | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (<div>
    <div className="form-grid">
      <div className="full"><label htmlFor="fg-name">Ürün adı *</label><input id="fg-name" className="fi" value={f.name} onChange={set('name')} placeholder="ör. Akülü darbeli somun sıkma makinesi" /></div>
      <div><label htmlFor="fg-model">Model (isteğe bağlı)</label><input id="fg-model" className="fi" value={f.model} onChange={set('model')} /></div>
      <div><label htmlFor="fg-code">Bildiğiniz GTİP (isteğe bağlı)</label><input id="fg-code" className="fi" inputMode="numeric" value={f.code} onChange={set('code')} placeholder="ör. 8467.29.51.00.00" /></div>
      <div style={{ display: 'flex', alignItems: 'flex-end' }}><button type="button" className="btn k" disabled={!f.name.trim()} onClick={() => setRun({ ...f, k: (run?.k ?? 0) + 1 })}>Sorgula</button></div>
    </div>
    <p className="sml muted">Marka ve teknik özellikleri bir sonraki adımda yazabilirsiniz. Serbest sorgu hiçbir ürüne kaydedilmez; onaylı GTİP için ürünü “Ürünler”den ekleyip ürün sayfasından kontrol edin.</p>
    {run && <div style={{ background: 'var(--bg)', borderRadius: 8, padding: '4px 12px 12px', marginTop: 8 }}>
      <GtipPanel key={run.k} free auto model={run.model.trim()} name={run.name.trim()} userCode={run.code.replace(/\D/g, '')} /></div>}
  </div>);
}
