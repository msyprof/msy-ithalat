'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { prepareUpload, finalizeUpload } from '@/app/(app)/belgeler/actions';

export async function sha256Hex(buf: ArrayBuffer) {
  const h = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}
/** Dosyayı tarayıcıdan doğrudan depoya yükler, sunucu doğrular, ardından yapay zekâ okumasını başlatır. */
export async function uploadOne(no: string, type: string, file: File, onStep?: (t: string) => void, source?: 'aktarim', sourcePath?: string) {
  onStep?.('Parmak izi hesaplanıyor…');
  const buf = await file.arrayBuffer();
  const sha = await sha256Hex(buf);
  const p = await prepareUpload(no, type, file.name, file.size, sha);
  if ('error' in p && p.error) throw new Error(p.error);
  onStep?.('Yükleniyor…');
  const put = await fetch((p as { url: string }).url, { method: 'PUT', body: buf, headers: { 'content-type': 'application/octet-stream' } });
  if (!put.ok) throw new Error('Yükleme başarısız (' + put.status + ')');
  onStep?.('Doğrulanıyor…');
  const f = await finalizeUpload((p as { token: string }).token, source ?? 'yukleme', sourcePath);
  if ('error' in f && f.error) throw new Error(f.error);
  const r = f as { id: string; ai: string };
  if (r.ai === 'bekliyor') {
    onStep?.('Yapay zekâ okuyor…');
    await fetch('/api/ai/isle', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: r.id }) }).catch(() => {});
  }
  return r;
}

export default function UploadButton({ no, type, label = 'Yükle', primary }: { no: string; type: string; label?: string; primary?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState(''); const [err, setErr] = useState('');
  const router = useRouter();
  return (<span className="upl">
    <input ref={ref} type="file" hidden accept=".pdf,.jpg,.jpeg,.png,.webp,.xlsx,.xls,.docx" onChange={async e => {
      const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
      setErr('');
      try { await uploadOne(no, type, file, setStep); setStep(''); router.refresh(); }
      catch (x) { setStep(''); setErr((x as Error).message); }
    }} />
    <button type="button" className={'btn sm' + (primary ? ' p' : '')} disabled={!!step} onClick={() => ref.current?.click()}>{step || label}</button>
    {err && <span className="sml" style={{ color: 'var(--rk)' }}>{err}</span>}
  </span>);
}
