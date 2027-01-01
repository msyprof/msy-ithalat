import ActionForm from '@/components/ActionForm';
import { belgedenDoldur } from '../actions';
import type { eksikBilgiler } from '@/lib/eksik-bilgi';

/** Özet sayfasının en üstü: boş bilgiler, nedeni, belgede varsa değeri ve tek düğmeyle doldurma. */
export default function EksikBilgiler({ no, E }: { no: string; E: ReturnType<typeof eksikBilgiler> }) {
  const simdi = E.liste.filter(x => x.simdi), sonra = E.liste.filter(x => !x.simdi), dolar = E.liste.filter(x => x.deger);
  if (!E.liste.length && !E.asama && !E.farklar.length) return <div className="card" style={{ marginBottom: 16 }}><h2 style={{ margin: 0 }}>Eksik bilgiler <span className="pill ok">Eksik yok</span></h2></div>;
  const git = (k: string) => k === 'gtip' ? `/dosyalar/${no}?sekme=kalemler` : '#' + k;
  return (<section className="card eksikb" style={{ marginBottom: 16 }}><h2>Eksik bilgiler {simdi.length ? <span className="pill w">{simdi.length} bilgi boş</span> : <span className="pill ok">Şu an eksik yok</span>}</h2>
    {E.asama && <div className="amsg w" style={{ maxWidth: 'none', marginTop: 0 }}>{E.asama}</div>}
    {E.farklar.map(x => <div key={x} className="amsg w" style={{ maxWidth: 'none', marginTop: 0 }}>{x} Doğrusunu aşağıdan seçip ya da yazıp kaydedin.</div>)}
    {dolar.length > 0 && <div className="ebd"><span>{dolar.length} bilgi yüklü belgelerinizde var. Yalnız boş kutular dolar, yazdıklarınız değişmez.</span><ActionForm action={belgedenDoldur}><input type="hidden" name="no" value={no} /><button className="btn p">Belgelerden doldur</button></ActionForm></div>}
    {simdi.length > 0 && <table className="t"><thead><tr><th>Boş bilgi</th><th>Neden gerekli</th><th>Belgede yazan</th></tr></thead><tbody>
      {simdi.map(x => <tr key={x.k}><td><a href={git(x.k)}><b>{x.ad}</b></a></td><td className="sml">{x.neden}</td><td className="sml">{x.deger ? <><b>{x.deger}</b> <span className="muted">({x.belge})</span></> : <span className="muted">Siz gireceksiniz</span>}</td></tr>)}</tbody></table>}
    {sonra.length > 0 && <p className="sml muted" style={{ marginBottom: 0 }}>Mal yüklenince girilecek: {sonra.map(x => x.ad).join(', ')}.</p>}
  </section>);
}
