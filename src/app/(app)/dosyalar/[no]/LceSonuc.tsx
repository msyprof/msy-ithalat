import type { Lce } from '@/lib/etiket-ce';
const S: Record<Lce['status'], [string, string]> = { ok: ['ok', 'CE belgesiyle uyumlu'], fark: ['r', 'Fark var'], yok: ['r', 'CE belgesi yok'], kismi: ['w', 'Kısmen karşılaştırıldı'], gerekmez: ['n', 'Gerekmez'] };
export default function LceSonuc({ x }: { x?: Lce }) {
  if (!x) return <span className="sml muted">Ürün etiketi okununca karşılaştırılır.</span>;
  return (<div className="lce"><span className={'pill ' + S[x.status][0]}>{S[x.status][1]}</span><div className="sml">{x.note}</div>
    {x.rows.length > 0 && <details><summary className="sml">Ayrıntı</summary>{x.rows.map(r => <div key={r.ad} className="sml" style={r.status === 'fark' ? { color: 'var(--rk)' } : undefined}><b>{r.ad}</b> {r.status === 'ok' ? '✓' : r.status === 'fark' ? '✕' : '?'}<br />Etiket: {r.etiket}<br />Belge: {r.belge}</div>)}<div className="sml muted">Bakılan belgeler: {x.docs.map(d => d.name).join(', ')}</div></details>}</div>);
}
