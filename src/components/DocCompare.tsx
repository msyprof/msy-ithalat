import Link from 'next/link';
import type { DocCompare } from '@/lib/doccompare';

const pill = (s: string) => <span className={'pill ' + (s === 'ok' ? 'ok' : s === 'bad' ? 'r' : 'w')}>{s === 'ok' ? 'Uygun' : s === 'bad' ? 'Sorunlu' : 'Değişti'}</span>;
const dt = (d: string) => new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeZone: 'Europe/Istanbul' }).format(new Date(d));

/** Uygunluk beyanının, tedarikçinin önceki onaylı beyanıyla karşılaştırması. */
export default function DocCompareView({ c, showDoc = true }: { c: DocCompare | null; showDoc?: boolean }) {
  if (!c) return <p className="sml muted">Uygunluk Beyanı (Declaration of Conformity) yüklenip okunduğunda, aynı modelin önceki onaylı beyanıyla burada karşılaştırılır.</p>;
  const table = (rows: DocCompare['rows']) => <table className="t"><tbody>{rows.map((r, i) => <tr key={i}><td style={{ width: 180 }}><b>{r.label}</b></td><td className="sml">{r.note}</td><td>{pill(r.status)}</td></tr>)}</tbody></table>;
  if (!c.ref) return <><p className="sml" style={{ margin: 0 }}>{c.approved
    ? <>Bu beyan <b>onaylı referans</b>. Aynı model(ler) için gelecek yeni uygunluk beyanları bununla karşılaştırılacak.</>
    : <>Bu beyandaki model(ler) için henüz onaylı bir uygunluk beyanı yok. Beyanı inceledikten sonra {showDoc ? <Link href={`/belgeler/${c.docId}`}>belgenin sayfasından</Link> : 'aşağıdan'} <b>“Onaylı referans olarak işaretle”</b> deyin; sonraki beyanlar bununla karşılaştırılır.</>}</p>{c.rows.length > 0 && <div style={{ marginTop: 10 }}>{showDoc && <p className="sml" style={{ margin: '0 0 6px' }}><b>{c.name}</b></p>}{table(c.rows)}</div>}</>;
  const bad = c.rows.filter(r => r.status === 'bad').length, warn = c.rows.filter(r => r.status === 'warn').length;
  return (<>
    <p className="sml" style={{ marginTop: 0 }}>
      {showDoc && <><b>{c.name}</b> · </>}Karşılaştırılan onaylı beyan: <Link href={`/belgeler/${c.ref.id}`}>{c.ref.name}</Link> ({c.ref.file_no}, onay {dt(c.ref.approved_at)})
      {' '}{bad ? <span className="pill r">{bad} sorun</span> : warn ? <span className="pill w">{warn} değişiklik</span> : <span className="pill ok">Değişiklik yok</span>}
    </p>
    {table(c.rows)}
  </>);
}
