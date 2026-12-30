'use client';
import { useRef, useState } from 'react';
const RESIM = /\.(jpe?g|png|webp)$/i;
/** Belge adına basınca belgenin kendisi açılır: fotoğraf aynı sayfada büyük görünür, PDF ve diğerleri yeni sekmede açılır. */
export default function BelgeAc({ id, name }: { id: string; name: string }) {
  const ref = useRef<HTMLDialogElement>(null), [ac, setAc] = useState(false), [st, setSt] = useState<'' | 'ok' | 'hata'>('');
  if (!RESIM.test(name)) return <a href={`/belge/${id}`} target="_blank" rel="noopener noreferrer">{name}</a>;
  return (<><button type="button" className="lnkb" onClick={() => { setAc(true); ref.current?.showModal(); }}>🖼 {name}</button>
    <dialog ref={ref} className="resim" aria-label={name} onClose={() => setAc(false)} onClick={e => { if (e.target === ref.current) ref.current?.close(); }}>
      <div className="rb"><b>{name}</b><span><a className="btn sm" href={`/belge/${id}`} target="_blank" rel="noopener noreferrer">Yeni sekmede aç</a> <button type="button" className="btn sm" onClick={() => ref.current?.close()}>Kapat</button></span></div>
      {ac && <>{!st && <p className="sml">Resim açılıyor…</p>}{st === 'hata' && <p className="sml" style={{ color: 'var(--rk)' }}>Resim açılamadı. Oturumunuz kapanmış olabilir; sayfayı yenileyip tekrar deneyin.</p>}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/belge/${id}`} alt={name} onLoad={() => setSt('ok')} onError={() => setSt('hata')} /></>}
    </dialog></>);
}
