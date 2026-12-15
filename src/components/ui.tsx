import { STATUS } from '@/lib/domain';
export function PageHead({ title, sub, children }: { title: React.ReactNode; sub?: React.ReactNode; children?: React.ReactNode }) {
  return <div className="ph"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>{children && <div className="fl" style={{ margin: 0 }}>{children}</div>}</div>;
}
export function StatusPill({ s }: { s: number }) {
  return <span className={'pill ' + (s === 6 ? 'ok' : s === 5 ? 'w' : s >= 3 ? 'k' : 'n')} style={s >= 3 && s < 5 ? { background: 'var(--ant)', color: '#fff' } : undefined}>{STATUS[s]}</span>;
}
export function Flow({ labels, current, done }: { labels: readonly string[]; current: number; done?: number }) {
  const d = done ?? current;
  return <div className="flow">{labels.map((l, i) => <div key={l} className={i < d ? 'dn' : i === current ? 'cu' : ''}>{l}</div>)}</div>;
}
export function Empty({ children }: { children: React.ReactNode }) { return <p className="muted" style={{ margin: '8px 0' }}>{children}</p>; }
