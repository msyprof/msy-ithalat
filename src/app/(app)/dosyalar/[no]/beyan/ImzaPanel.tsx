'use client';
import { useState } from 'react';
import UploadButton from '@/components/UploadButton';
import SilBtn from '@/components/SilBtn';
import ActionForm from '@/components/ActionForm';
import { linkIptal, linkOlustur } from './imza-actions';
type L = { id: string; url: string; mesaj: string; durum: string; mode: string; at: string; exp: string; acildi: string | null; gruplar: { name: string; models: string; docs: { id: string; name: string; ai: string; signed: boolean; date: string | null; gec: boolean }[] }[] };
function Kopya({ t, label, p }: { t: string; label: string; p?: boolean }) {
  const [m, setM] = useState(''); return <button type="button" className={'btn sm' + (p ? ' p' : '')} onClick={async () => { try { await navigator.clipboard.writeText(t); setM('Kopyalandı ✓'); } catch { setM('Kopyalanamadı'); } setTimeout(() => setM(''), 2500); }}>{m || label}</button>;
}
export default function ImzaPanel({ no, gec, gruplar, linkler }: { no: string; gec: boolean; gruplar: { key: string; name: string; models: string; imzali: boolean; bos: boolean; liste: string[]; belgeler: { id: string; name: string; taslak: boolean; imzasiz: boolean }[] }[]; linkler: L[] }) {
  const [sel, setSel] = useState(() => gruplar.filter(g => !g.imzali && !g.bos).map(g => g.key));
  if (!gruplar.length) return null;
  const pdf = `/dosyalar/${encodeURIComponent(no)}/beyan/pdf?${sel.map(k => 'g=' + encodeURIComponent(k)).join('&')}`;
  return (<section className="card no-print imzp"><h2>Fabrikaya gönder</h2>
    <p className="sml" style={{ marginTop: 0 }}>{gec ? 'Fatura kesilmiş veya mal yüklenmiş. Link, fabrikadan önceden imzaladığı declaration’ı ister. Yeni belge hazırlayacaksanız PDF’i indirin; tarihi boştur, fabrika imzaladığı gerçek günü yazar. TSE yükleme sonrası tarihi kabul etmeyebilir.' : 'Fabrika linki açar, belgeyi kendisi imzalayıp kaşeler ve geri yükler. İsterseniz aynı belgeyi PDF olarak indirip kendiniz gönderin. Tarihi, imzaladığı gün fabrika yazar.'}</p>
    <ActionForm action={linkOlustur}>
      <input type="hidden" name="no" value={no} />
      <div className="imzg">{gruplar.map(g => <label key={g.key}><input type="checkbox" name="g" value={g.key} disabled={g.bos} checked={sel.includes(g.key)} onChange={e => setSel(e.target.checked ? [...sel, g.key] : sel.filter(x => x !== g.key))} /> <b>{g.name}</b> <span className="sml">{g.models}{g.imzali ? ' · imzalısı var' : ''}{g.bos ? ' · direktif listesi boş' : ''}</span></label>)}</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}><button className="btn p" disabled={!sel.length}>Fabrika linki oluştur</button>{(sel.length ? <a className="btn" href={pdf}>PDF indir ({sel.length} declaration)</a> : <button type="button" className="btn" disabled>PDF indir</button>)}</div>
      {!gec && <p className="sml muted" style={{ marginBottom: 0 }}>Link ve PDF, kaydedilmiş taslaktan hazırlanır. Aşağıda değişiklik yaptıysanız önce “Taslağı kaydet”e basın; eski link eski hâliyle kalır.</p>}
    </ActionForm>
    <h3>Kendiniz indirin, kendiniz yükleyin</h3>
    <table className="t"><tbody>{gruplar.map(g => <tr key={g.key}><td><b>{g.name}</b> <span className="sml">{g.models}</span>
      {g.belgeler.map(d => <div key={d.id} className="sml" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 4 }}><a href={`/belge/${d.id}`} target="_blank" rel="noopener noreferrer">{d.name}</a> <span className={'pill ' + (d.taslak || d.imzasiz ? 'w' : 'ok')}>{d.taslak ? 'İmzasız taslak' : d.imzasiz ? 'İmza görünmüyor, imzalı sayılmadı' : 'İmzalı'}</span><SilBtn id={d.id} name={d.name} back={`/dosyalar/${no}/beyan`} others={gruplar.filter(q => q.key !== g.key && q.belgeler.some(y => y.id === d.id)).map(q => q.name)} /></div>)}</td>
      <td><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>{!g.bos && <a className="btn sm" aria-label={`${g.name}: taslak PDF indir`} href={`/dosyalar/${encodeURIComponent(no)}/beyan/pdf?g=${encodeURIComponent(g.key)}`}>Taslağı indir</a>}<UploadButton no={no} type="UB" models={g.liste} label="İmzalıyı yükle" aria={`${g.name}: imzalı declaration yükle`} primary /><UploadButton no={no} type="EK" models={g.liste} taslak label="İmzasız yükle" aria={`${g.name}: imzasız taslak yükle`} /></div></td></tr>)}</tbody></table>
    <p className="sml muted">İmzasız yüklediğiniz belge dosyada taslak olarak saklanır. TSE ve gümrük listesinde imzalı declaration yerine geçmez.</p>
    {linkler.map(l => <div key={l.id} className="imzl">
      <div><b>{l.at} tarihli link</b> <span className={'pill ' + (l.durum === 'aktif' ? 'ok' : 'n')}>{l.durum === 'aktif' ? `${l.exp} tarihine kadar açık` : l.durum === 'iptal' ? 'İptal edildi' : 'Süresi doldu'}</span> <span className="sml">{l.acildi ? `İlk açılış: ${l.acildi}` : 'Henüz açılmadı'}</span></div>
      <ul>{l.gruplar.map(g => <li key={g.name + g.models}><b>{g.name}</b> <span className="sml">{g.models}</span> {g.docs.length ? g.docs.map(d => <span key={d.id}> <a href={`/belgeler/${d.id}`}>{d.name}</a> <span className="sml">{d.date ? `tarihi ${d.date}` : d.ai === 'hata' ? 'okunamadı, imzalı sayılmadı' : d.ai === 'okundu' ? 'tarihi okunamadı, imzalı sayılmadı' : 'okunuyor'}</span>{d.ai === 'okundu' && !d.signed && <> <span className="pill r">İmza veya kaşe görünmüyor, imzalı sayılmadı</span></>}{d.gec && <> <span className="pill r">Tarih fatura veya yüklemeden sonra, kabul edilmez</span></>}</span>) : <span className="pill w">Bekleniyor</span>}</li>)}</ul>
      {l.durum === 'aktif' && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}><Kopya t={l.mesaj} label="Mesajı kopyala (İngilizce + Çince)" p /><Kopya t={l.url} label="Yalnız linki kopyala" /><a className="btn sm" href={l.url} target="_blank" rel="noopener noreferrer">Fabrikanın göreceği sayfa</a>
        <ActionForm action={linkIptal} confirm="Bu link iptal edilsin mi? Fabrika artık açamaz; gelen belgeler dosyada kalır."><input type="hidden" name="id" value={l.id} /><input type="hidden" name="no" value={no} /><button className="btn sm">İptal et</button></ActionForm></div>}
    </div>)}
  </section>);
}
