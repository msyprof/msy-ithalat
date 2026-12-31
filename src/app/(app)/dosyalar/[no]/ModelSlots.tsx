import Link from 'next/link';
import UploadButton from '@/components/UploadButton';
import BelgeAc from '@/components/BelgeAc';
import SilBtn from '@/components/SilBtn';
import ActionForm from '@/components/ActionForm';
import { reuseDoc } from '@/app/(app)/belgeler/actions';
import type { Prior } from '@/lib/reuse';
import { fmtDate } from '@/lib/domain';
import type { ModelSlots as MS, Slot } from '@/lib/models';

const COLS: Record<string, { slot: Slot; head: string; kind?: 'urun' | 'koli' }[]> = {
  CE: [{ slot: 'CE', head: 'CE belgesi' }], UB: [{ slot: 'UB', head: 'Uygunluk beyanı' }],
  ET: [{ slot: 'urun', head: 'Ürün etiketi', kind: 'urun' }, { slot: 'koli', head: 'Koli etiketi', kind: 'koli' }],
};
/** Her ürün kalemi için ayrı belge satırı: yüklüyse adı, değilse o kaleme özel yükleme düğmesi. */
export default function ModelSlots({ no, type, rows, names, extra, late, prior }: { prior?: Prior; no: string; type: 'CE' | 'UB' | 'ET'; rows: MS[]; names: Record<string, string>; late?: boolean; extra?: (id: string) => React.ReactNode }) {
  const cols = COLS[type];
  if (!rows.length) return <span className="sml muted" style={{ display: 'block', marginTop: 6 }}>Ürün kalemlerini girdiğinizde sistem sertifika gereken her kalem için ayrı belge isteyecek.</span>;
  return (<div className="mslots" style={{ gridTemplateColumns: `minmax(120px,1.1fr) repeat(${cols.length},minmax(0,2fr))` }} role="table" aria-label="Kalem bazında belgeler">
    <div role="row"><b role="columnheader">Kalem</b>{cols.map(c => <b role="columnheader" key={c.slot}>{c.head}</b>)}</div>
    {rows.map(r => <div role="row" key={r.model}><span role="cell"><strong>{r.model}</strong>{names[r.model] && <small>{names[r.model]}</small>}</span>
      {cols.map(c => { const s = r.slots[c.slot]; return <span role="cell" data-head={c.head} key={c.slot}>
        {s.docs.map(d => <span className="mdoc" key={d.id}><i className={'pill ' + (d.mismatch || d.status === 'hata' ? 'r' : d.status === 'okundu' || d.status === 'desteklenmiyor' ? 'ok' : 'w')}>{d.mismatch ? 'Model tutmuyor' : d.status === 'hata' ? 'Okunamadı' : d.status === 'okundu' || d.status === 'desteklenmiyor' ? 'Model doğru' : 'Okunuyor'}</i>
          <BelgeAc id={d.id} name={d.name} /><Link className="sml" href={`/belgeler/${d.id}`}>Okunan bilgiler</Link>{extra?.(d.id)}<SilBtn id={d.id} name={d.name} back={`/dosyalar/${no}`} others={rows.filter(q => q.model !== r.model && cols.some(z => q.slots[z.slot].docs.some(y => y.id === d.id))).map(q => q.model)} /></span>)}
        {!s.docs.length && (s.pending ? <span className="muted">Yüklenen belge okunuyor…</span> : s.opt ? <span className="mdoc"><i className="pill n">Zorunlu değil</i><span className="sml muted">Akü, pil tebliğine tabi; ithalatta aranmaz.</span><UploadButton no={no} type={type} model={r.model} kind={c.kind} label="Yükle" /></span> : <span className="mdoc"><i className={'pill ' + (late ? 'r' : 'n')}>{late ? 'Eksik' : 'Bekleniyor'}</i><UploadButton no={no} type={type} model={r.model} kind={c.kind} label="Yükle" />
          {prior?.[r.model] && <span className="mprior"><span>Önceki dosyada var ({prior[r.model].file_no}): <Link href={`/belgeler/${prior[r.model].id}`}>{prior[r.model].name}</Link>{prior[r.model].expiry ? `, geçerlilik ${fmtDate(prior[r.model].expiry)}` : ''}</span>
            <ActionForm action={reuseDoc}><input type="hidden" name="no" value={no} /><input type="hidden" name="id" value={prior[r.model].id} /><input type="hidden" name="model" value={r.model} /><button className="btn sm p">Bunu kullan</button></ActionForm></span>}</span>)}
        {s.docs.some(d => d.mismatch || d.status === 'hata') && <UploadButton no={no} type={type} model={r.model} kind={c.kind} label="Doğrusunu yükle" />}
      </span>; })}</div>)}
  </div>);
}
