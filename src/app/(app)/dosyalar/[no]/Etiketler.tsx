import Link from 'next/link';
import UploadButton from '@/components/UploadButton';
import BelgeAc from '@/components/BelgeAc';
import SilBtn from '@/components/SilBtn';
import LceSonuc from './LceSonuc';
import type { Lce } from '@/lib/etiket-ce';
import EtiketEsle from './EtiketEsle';
import { sameModel, type ModelSlots } from '@/lib/models';

const AD = { urun: 'Ürün etiketi', koli: 'Koli etiketi' } as const, Z = ['urun', 'koli'] as const;
/** Etiket fotoğrafları: önce ne istendiği, sonra yalnızca eksikler, en altta yüklenenler. */
export default function Etiketler({ no, rows, names, eski, icinde, lce }: { lce: Lce[]; icinde: Record<string, string[]>; eski: string[]; no: string; rows: ModelSlots[]; names: Record<string, string> }) {
  const eksik = Z.flatMap(z => rows.filter(r => !r.slots[z].docs.length && !r.slots[z].pending && !r.slots[z].opt).map(r => ({ z, m: r.model })));
  const var_ = rows.filter(r => Z.some(z => r.slots[z].docs.length)), n = new Set(rows.flatMap(r => Z.flatMap(z => r.slots[z].docs.map(d => d.id)))).size;
  return (<div className="etk">
    <div className="etk2">
      <div><svg viewBox="0 0 64 48" aria-hidden="true"><path d="M8 10h34v14H28l-3 18H14l3-18H8z" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M42 14h12v6H42" fill="none" stroke="currentColor" strokeWidth="2" /><rect x="13" y="13" width="18" height="8" fill="var(--red)" /></svg>
        <div><b>Ürün etiketi</b><span>Ürünün <b>kendi üzerindeki</b> küçük etiket. Model, voltaj, CE ve seri no yazar.</span></div></div>
      <div><svg viewBox="0 0 64 48" aria-hidden="true"><path d="M6 14h52v30H6zM6 14l8-10h36l8 10M32 4v10" fill="none" stroke="currentColor" strokeWidth="2" /><rect x="14" y="22" width="22" height="14" fill="var(--red)" /></svg>
        <div><b>Koli etiketi</b><span>Ürünün geldiği <b>karton kolinin</b> üzerindeki baskı. Model, adet ve ağırlık yazar.</span></div></div>
    </div>
    <EtiketEsle ids={eski} />
    {eksik.length ? <><h4>Sizden istenen {eksik.length} fotoğraf</h4>
      <p className="sml muted">Fabrikadan isteyin. Fotoğrafı ilgili satıra yükleyin veya “Toplu yükle” ile hepsini birden verin; sistem modeli okuyup yerine koyar.</p>
      <ul>{eksik.map(e => <li key={e.z + e.m}><span><b>{e.m}</b> {names[e.m] && <small>{names[e.m]}</small>} → <b>{e.z === 'urun' ? 'ürünün üzerindeki etiket' : 'kolinin üzerindeki etiket'}</b></span><UploadButton no={no} type="ET" model={e.m} kind={e.z} label="Fotoğraf yükle" /></li>)}</ul></> : <p className="sml"><span className="pill ok">Tamam</span> Bütün modellerin ürün ve koli etiketi yüklenmiş.</p>}
    {var_.length > 0 && <details open><summary><b>Eşleşen fotoğraflar</b> <span className="sml muted">{n} fotoğraf · büyütmek için adına basın</span></summary>
      <div className="mslots" style={{ gridTemplateColumns: 'minmax(84px,.7fr) repeat(2,minmax(0,1.7fr)) minmax(0,1.5fr)' }} role="table" aria-label="Modellere eşleşen etiket fotoğrafları">
        <div role="row"><b role="columnheader">Model</b><b role="columnheader">Ürün etiketi</b><b role="columnheader">Koli etiketi</b><b role="columnheader">Ürün etiketi ↔ CE belgesi</b></div>
        {rows.map(r => <div role="row" key={r.model}><span role="cell"><strong>{r.model}</strong>{names[r.model] && <small>{names[r.model]}</small>}</span>
          {Z.map(z => <span role="cell" data-head={AD[z]} key={z}>{!r.slots[z].docs.length && r.slots[z].opt && !r.slots[z].pending ? <span className="mdoc"><span className="pill n">Gerekmez</span><span className="sml muted">Akü aletin kutusunda gelir. Ayrı kolisi varsa yükleyin.</span><UploadButton no={no} type="ET" model={r.model} kind={z} label="Yükle" /></span> : !r.slots[z].docs.length ? <span className={'pill ' + (r.slots[z].pending ? 'w' : 'r')}>{r.slots[z].pending ? 'Okunuyor' : 'Eksik'}</span> : r.slots[z].docs.map(d => { const ic = icinde[d.id] ?? []; return (<div key={d.id} className="esf">
            <div className="mdoc"><span className={'pill ' + (d.mismatch || d.status === 'hata' ? 'r' : 'ok')}>{d.mismatch ? 'Model tutmuyor' : d.status === 'hata' ? 'Okunamadı' : 'Model doğru'}</span><BelgeAc id={d.id} name={d.name} /></div>
            {ic.length > 1 && <div className="sml">Bu fotoğrafta: {ic.map((m, k) => { const v = rows.find(q => sameModel(q.model, m)); return <span key={m}>{k ? ', ' : ''}{v ? <b>{v.model}</b> : <span className="muted">{m} (dosyada yok)</span>}</span>; })}</div>}
            <div className="mdoc"><Link className="sml" href={`/belgeler/${d.id}`}>Okunan bilgiler</Link><SilBtn id={d.id} name={d.name} back={`/dosyalar/${no}`} others={rows.filter(q => q.model !== r.model && Z.some(y => q.slots[y].docs.some(x => x.id === d.id))).map(q => q.model)} /></div></div>); })}</span>)}<span role="cell" data-head="Ürün etiketi ↔ CE belgesi"><LceSonuc x={lce.find(q => q.model === r.model)} /></span></div>)}
      </div></details>}
  </div>);
}
