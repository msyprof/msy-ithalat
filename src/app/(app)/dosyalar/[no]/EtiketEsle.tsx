'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { etiketAyir } from '@/app/(app)/belgeler/actions';
/** Bu özellikten önce yüklenmiş fotoğraflar için: her birindeki bütün etiketleri sırayla okur ve modellere dağıtır. */
export default function EtiketEsle({ ids }: { ids: string[] }) {
  const [n, setN] = useState(-1), [msg, setMsg] = useState(''), router = useRouter();
  async function go() {
    setMsg(''); let bad = 0, son = '';
    for (const [i, id] of ids.entries()) { setN(i); try { const r = await etiketAyir(id); if (r.error) { bad++; son = r.error; if (/bakiye|bütçe|credit|anahtar/i.test(r.error)) break; } } catch { bad++; son = 'Bağlantı koptu'; } }
    setN(-1); setMsg(bad ? `${bad} fotoğraf okunamadı (${son}). Eski kayıtları değişmedi; yeniden deneyebilirsiniz.` : 'Bitti. Bulunan etiketler modellere eklendi.'); router.refresh();
  }
  if (!ids.length) return msg ? <div className="amsg o" role="status">{msg}</div> : null;
  return (<div className="esle"><span>{n >= 0 ? `${n + 1}/${ids.length} fotoğraf okunuyor, sayfayı kapatmayın…` : `Yüklediğiniz ${ids.length} fotoğrafta başka modellerin etiketi de olabilir. Sistem hepsini okuyup yerine koysun.`}</span>
    <button type="button" className="btn sm p" disabled={n >= 0} onClick={go}>{n >= 0 ? 'Okunuyor…' : 'Otomatik eşleştir'}</button>{msg && <p className="sml" role="status">{msg}</p>}</div>);
}
