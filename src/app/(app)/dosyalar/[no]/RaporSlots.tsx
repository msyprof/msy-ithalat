import Link from 'next/link';
import UploadButton from '@/components/UploadButton';
import BelgeAc from '@/components/BelgeAc';
import SilBtn from '@/components/SilBtn';
import ActionForm from '@/components/ActionForm';
import { rereadDoc } from '@/app/(app)/belgeler/actions';
import type { RaporDoc, RaporModel } from '@/lib/rapor-slot';

const P: Record<RaporDoc['durum'], [string, string]> = { ok: ['ok', 'Var'], motor: ['ok', 'Var'], elle: ['w', 'Raporda bu model yazmıyor'], kismi: ['w', 'Yalnız bir bölümü var'], okunuyor: ['w', 'Okunuyor'], hata: ['r', 'Okunamadı'], anlasilmadi: ['r', 'Bu konunun raporu değil'] };
export const YenidenOku = ({ id }: { id: string }) => <ActionForm action={rereadDoc}><input type="hidden" name="id" value={id} /><button className="btn sm p">Yeniden oku</button></ActionForm>;

/** Her ürün kalemi için gereken test raporları: konu konu, her birinin kendi yükleme düğmesi. */
export default function RaporSlots({ no, rows, names }: { no: string; rows: RaporModel[]; names: Record<string, string> }) {
  return (<div className="mslots rapor" style={{ gridTemplateColumns: 'minmax(120px,1fr) minmax(0,4fr)' }} role="table" aria-label="Model model test raporları">
    <div role="row"><b role="columnheader">Kalem</b><b role="columnheader">Gereken raporlar</b></div>
    {rows.map(r => <div role="row" key={r.model}><span role="cell"><strong>{r.model}</strong>{names[r.model] && <small>{names[r.model]}</small>}</span>
      <div role="cell">{r.satirlar.map(s => { const tamam = s.docs.some(d => d.durum === 'ok' || d.durum === 'motor'), suren = s.docs.some(d => d.durum === 'okunuyor');
        return (<div className="rs" key={s.konu}><div><strong>{s.ad}</strong>{!tamam && <small>{s.ipucu}</small>}</div><div>
          {s.docs.map(d => <span className="mdoc" key={d.id}><i className={'pill ' + P[d.durum][0]}>{P[d.durum][1]}</i><BelgeAc id={d.id} name={d.name} />{d.sertifika && <span className="sml muted">CE bölümündeki sertifika</span>}<Link className="sml" href={`/belgeler/${d.id}`}>Okunan bilgiler</Link>{d.durum === 'motor' && <span className="sml muted">Bu belge motora verilir, makine modeli yazmaz.{d.motor ? ` Belgedeki motor: ${d.motor}.` : ''} Makinenizdeki motorun adıyla aynı olmalı.</span>}{d.durum === 'hata' && <YenidenOku id={d.id} />}{!d.sertifika && <SilBtn id={d.id} name={d.name} back={`/dosyalar/${no}`} others={rows.filter(q => q.model !== r.model && q.satirlar.some(z => z.docs.some(y => y.id === d.id))).map(q => q.model)} />}</span>)}
          {!tamam && !suren && <span className="mdoc">{s.elde ? <i className="pill n">Belge sizde</i> : s.opt ? <i className="pill n">Zorunlu değil</i> : !s.docs.length && <i className="pill w">Eksik</i>}<UploadButton no={no} type="TR" model={r.model} konu={'istenen:' + s.konu} label={s.docs.length ? 'Doğrusunu yükle' : 'Yükle'} aria={`${r.model}: ${s.ad} yükle`} /></span>}
        </div></div>); })}</div></div>)}
  </div>);
}
