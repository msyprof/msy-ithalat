'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { imzaBitir, imzaHazirla, imzaOku } from './actions';
export default function Yukle({ id, s, n, again }: { id: string; s: string; n: number; again: boolean }) {
  const ref = useRef<HTMLInputElement>(null), router = useRouter();
  const [step, setStep] = useState(''), [err, setErr] = useState(''), [ok, setOk] = useState(''), [notes, setNotes] = useState<string[]>([]);
  async function go(f: File) {
    setErr(''); setOk(''); setNotes([]); setStep('Uploading… / 上传中…');
    try {
      const buf = await f.arrayBuffer(), sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join('');
      const p = await imzaHazirla(id, s, n, f.name, f.size, sha); if (!p.url) throw new Error(p.error);
      const put = await fetch(p.url, { method: 'PUT', body: buf, headers: { 'content-type': 'application/octet-stream' } }); if (!put.ok) throw new Error('Upload failed, please try again. / 上传失败，请重试。');
      const r = await imzaBitir(id, s, p.token!); if (!r.doc) throw new Error(r.error);
      setOk('Received, thank you. / 已收到，谢谢。'); router.refresh(); setStep('Checking the date… / 正在核对日期…');
      const o = await imzaOku(id, s, r.doc).catch(() => ({ notes: [] as string[] })); setNotes(o.notes);
    } catch (e) { const m = (e as Error).message; setErr(/fetch|network/i.test(m) ? 'Connection problem, please try again. / 网络问题，请重试。' : m); }
    setStep('');
  }
  return (<>
    <input ref={ref} type="file" hidden accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) go(f); }} />
    <button type="button" className="btn p" disabled={!!step} onClick={() => ref.current?.click()}>{step || (again ? 'Upload another copy / 重新上传' : 'Upload signed copy / 上传签署件')}</button>
    <div role="status" className="dur">{ok && <p className="gel">{ok}</p>}{notes.map(x => <p key={x} className="uy">{x}</p>)}</div>{err && <p role="alert" className="hat">{err}</p>}
  </>);
}
