'use client';
import { useActionState, startTransition, useEffect, useRef } from 'react';
export type AState = { error?: string; ok?: string } | undefined;

/** Sunucu işlemi çalıştıran form: hata mesajını gösterir, hata olursa alanları silmez. */
export default function ActionForm({ action, children, submit, className, resetOnOk, confirm }: {
  action: (s: AState, fd: FormData) => Promise<AState>; children: React.ReactNode; submit?: string; className?: string; resetOnOk?: boolean; confirm?: string;
}) {
  const [s, act, pending] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (s?.ok && resetOnOk) ref.current?.reset(); }, [s, resetOnOk]);
  return (<form ref={ref} className={className} onSubmit={e => {
    e.preventDefault();
    if (confirm && !window.confirm(confirm)) return;
    const fd = new FormData(e.currentTarget); startTransition(() => act(fd));
  }}>
    {children}
    {s?.error && <div className="amsg e" role="alert">{s.error}</div>}
    {s?.ok && <div className="amsg o" role="status">{s.ok}</div>}
    {submit && <div style={{ marginTop: 14 }}><button className="btn p" disabled={pending}>{pending ? 'Kaydediliyor…' : submit}</button></div>}
  </form>);
}
