'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { okumaTamamla } from '@/app/(app)/belgeler/actions';
/** Bu özelliklerden önce okunmuş belgelerin eksik alanlarını sırayla tamamlar. */
export default function EtiketEsle({ ids }: { ids: string[] }) {
  const [n, setN] = useState(-1), [msg, setMsg] = useState(''), router = useRouter();
  async function go() {
    setMsg(''); let bad = 0, son = '';
    for (const [i, id] of ids.entries()) { setN(i); try { const r = await okumaTamamla(id); if (r.error) { bad++; son = r.error; if (/bakiye|bütçe|credit|ANTHROPIC/i.test(r.error)) break; } } catch { bad++; son = 'Bağlantı koptu'; } }
    setN(-1); setMsg(bad ? `${bad} belge okunamadı (${son}). Eski kayıtları değişmedi; yeniden deneyebilirsiniz.` : 'Bitti. Okunan bilgiler etiket karşılaştırmasına ve declaration taslağına eklendi.'); router.refresh();
  }
  if (!ids.length) return msg ? <div className="amsg o" role="status">{msg}</div> : null;
  return (<div className="esle"><span>{n >= 0 ? `${n + 1}/${ids.length} belge okunuyor, sayfayı kapatmayın…` : `Etiketleri karşılaştırmak ve declaration’daki belge numaralarını doldurmak için ${ids.length} belge bir kez daha okunmalı. Yapay zekâ bakiyenizden küçük bir tutar harcar.`}</span>
    <button type="button" className="btn sm p" disabled={n >= 0} onClick={go}>{n >= 0 ? 'Okunuyor…' : 'Oku ve karşılaştır'}</button>{msg && <p className="sml" role="status">{msg}</p>}</div>);
}
