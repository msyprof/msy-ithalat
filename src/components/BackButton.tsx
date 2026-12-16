'use client';
import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';

/** Üst çubuktaki "Geri" düğmesi. Telefonda ana ekrandan açıldığında tarayıcının geri tuşu olmadığı için gerekli.
 *  Bu oturumda sistem içinde gezinilmişse bir önceki sayfaya, değilse bir üst sayfaya (o da yoksa panele) gider. */
export default function BackButton() {
  const path = usePathname(); const router = useRouter();
  useEffect(() => { try { sessionStorage.setItem('msy_nav', String(Number(sessionStorage.getItem('msy_nav') || 0) + 1)); } catch { /* depolama kapalı */ } }, [path]);
  if (path === '/') return null;
  const up = () => { const seg = path.split('/').filter(Boolean); return seg.length > 1 ? '/' + seg.slice(0, -1).join('/') : '/'; };
  return <button type="button" className="btn sm back" aria-label="Geri" onClick={() => {
    let n = 0; try { n = Number(sessionStorage.getItem('msy_nav') || 0); } catch { /* yok */ }
    if (n > 1) router.back(); else router.push(up());
  }}>← Geri</button>;
}
