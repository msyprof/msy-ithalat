import Link from 'next/link';
import UploadButton from '@/components/UploadButton';
import BelgeAc from '@/components/BelgeAc';
import SilBtn from '@/components/SilBtn';
import type { ModelSlots } from '@/lib/models';

const AD = { urun: 'Ürün etiketi', koli: 'Koli etiketi' } as const, Z = ['urun', 'koli'] as const;
/** Etiket fotoğrafları: önce ne istendiği, sonra yalnızca eksikler, en altta yüklenenler. */
export default function Etiketler({ no, rows, names }: { no: string; rows: ModelSlots[]; names: Record<string, string> }) {
  const eksik = Z.flatMap(z => rows.filter(r => !r.slots[z].docs.length && !r.slots[z].pending).map(r => ({ z, m: r.model })));
  const var_ = rows.filter(r => Z.some(z => r.slots[z].docs.length)), n = new Set(rows.flatMap(r => Z.flatMap(z => r.slots[z].docs.map(d => d.id)))).size;
  return (<div className="etk">
    <div className="etk2">
      <div><svg viewBox="0 0 64 48" aria-hidden="true"><path d="M8 10h34v14H28l-3 18H14l3-18H8z" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M42 14h12v6H42" fill="none" stroke="currentColor" strokeWidth="2" /><rect x="13" y="13" width="18" height="8" fill="var(--red)" /></svg>
        <div><b>Ürün etiketi</b><span>Ürünün <b>kendi üzerindeki</b> küçük etiket. Model, voltaj, CE ve seri no yazar.</span></div></div>
      <div><svg viewBox="0 0 64 48" aria-hidden="true"><path d="M6 14h52v30H6zM6 14l8-10h36l8 10M32 4v10" fill="none" stroke="currentColor" strokeWidth="2" /><rect x="14" y="22" width="22" height="14" fill="var(--red)" /></svg>
        <div><b>Koli etiketi</b><span>Ürünün geldiği <b>karton kolinin</b> üzerindeki baskı. Model, adet ve ağırlık yazar.</span></div></div>
    </div>
    {eksik.length ? <><h4>Sizden istenen {eksik.length} fotoğraf</h4>
      <p className="sml muted">Fabrikadan isteyin. Fotoğrafı ilgili satıra yükleyin veya “Toplu yükle” ile hepsini birden verin; sistem modeli okuyup yerine koyar.</p>
      <ul>{eksik.map(e => <li key={e.z + e.m}><span><b>{e.m}</b> {names[e.m] && <small>{names[e.m]}</small>} → <b>{e.z === 'urun' ? 'ürünün üzerindeki etiket' : 'kolinin üzerindeki etiket'}</b></span><UploadButton no={no} type="ET" model={e.m} kind={e.z} label="Fotoğraf yükle" /></li>)}</ul></> : <p className="sml"><span className="pill ok">Tamam</span> Bütün modellerin ürün ve koli etiketi yüklenmiş.</p>}
    {var_.length > 0 && <details><summary><b>Yüklenen fotoğraflar ({n})</b> <span className="sml muted">Büyütmek için adına basın</span></summary>
      {var_.map(r => <div key={r.model} className="etm"><b>{r.model}</b>{Z.map(z => r.slots[z].docs.map(d => <div key={z + d.id} className="mdoc"><span className="pill n">{AD[z]}</span>{d.mismatch ? <span className="pill r">Model tutmuyor</span> : d.status === 'hata' ? <span className="pill r">Okunamadı</span> : null}
        <BelgeAc id={d.id} name={d.name} /><Link className="sml" href={`/belgeler/${d.id}`}>Okunan bilgiler</Link><SilBtn id={d.id} name={d.name} back={`/dosyalar/${no}`} others={rows.filter(q => q.model !== r.model && Z.some(y => q.slots[y].docs.some(x => x.id === d.id))).map(q => q.model)} /></div>))}</div>)}</details>}
  </div>);
}
