'use client';
import { useActionState, startTransition } from 'react';
import { markSeen, startScan } from './actions';

/** “Gördüm” düğmesi: uyarıyı (veya birden çok uyarıyı) görüldü olarak işaretler. */
export function SeenButton({ ids, label = 'Gördüm' }: { ids: number[]; label?: string }) {
  const [s, act, pending] = useActionState(markSeen, undefined);
  return <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
    <button type="button" className="btn sm" disabled={pending} onClick={() => { const fd = new FormData(); ids.forEach(i => fd.append('id', String(i))); startTransition(() => act(fd)); }}>{pending ? '…' : label}</button>
    {s?.error && <span className="sml" style={{ color: 'var(--red)' }}>{s.error}</span>}
  </span>;
}

export function ScanButton({ news }: { news: boolean }) {
  const [s, act, pending] = useActionState(startScan, undefined);
  return <div>
    <button type="button" className="btn p" disabled={pending} onClick={() => { const fd = new FormData(); if (news) fd.set('haber', '1'); startTransition(() => act(fd)); }}>
      {pending ? 'Başlatılıyor…' : news ? 'Şimdi tara (haber özeti dahil)' : 'Şimdi tara'}</button>
    {s?.error && <div className="amsg e" role="alert">{s.error}</div>}
    {s?.ok && <div className="amsg o" role="status">{s.ok}</div>}
  </div>;
}
