'use client';
import { useEffect, useState } from 'react';
import { feasibilityData, saveFeas } from './actions';
import { parseNum } from '@/lib/num';
import { parseRate } from '@/lib/rate';

// Kullanılabilir hacim/ağırlık: istif boşlukları düşülmüş yaklaşık değerler (tedarikçi yükleme planıyla teyit edilmeli)
const CT = { '20GP': { cbm: 28, kg: 21500, l: "20' GP" }, '40GP': { cbm: 58, kg: 26500, l: "40' GP" }, '40HC': { cbm: 68, kg: 26500, l: "40' HC" } } as const;
type CK = keyof typeof CT;
const COSTS = [
  ['liman', 'Gemi acentası, liman, THC, ordino (TL)'], ['antrepo', 'Antrepo / ardiye (TL)'], ['musavir', 'Gümrük müşaviri (TL)'],
  ['tse', 'TSE / TAREKS denetim (TL)'], ['nakliye', 'İç lojistik: liman → depo (TL)'], ['diger', 'Diğer (TL)'],
] as const;
const n = (s: string, money = false) => { const x = parseNum(s, { money }); return x && Number.isFinite(x) ? x : 0; };
const f2 = (x: number) => x.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const f0 = (x: number) => Math.round(x).toLocaleString('tr-TR');
type Data = Awaited<ReturnType<typeof feasibilityData>>;

/** 1 konteyner geliş maliyeti fizibilitesi. KDV indirilir / indirilemez iki senaryo. */
export default function Feasibility({ code, checkId, initial, model = '' }: { code: string; checkId?: string; initial?: Record<string, string> | null; model?: string }) {
  const [ct, setCt] = useState<CK>((initial?.ct as CK) in CT ? (initial!.ct as CK) : '40HC');
  const [v, setV] = useState<Record<string, string>>({ price: '', upc: '', ckg: '', dim: '', fr: '', ins: '3', bank: '', fx: '', gv: '', igv: '', ...(initial ?? {}) });
  const [saved, setSaved] = useState('');
  // Girilen değerler sorgu kaydına otomatik kaydedilir (1,5 sn sonra)
  useEffect(() => { if (!checkId) return; const t = setTimeout(() => { saveFeas(checkId, { ...v, ct }).catch(() => null).then(() => setSaved(new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }))); }, 1500); return () => clearTimeout(t); }, [v, ct, checkId]);
  const [data, setData] = useState<Data | null>(null); const [loading, setLoading] = useState(false);
  const [hints, setHints] = useState<string[]>([]); const [loadErr, setLoadErr] = useState('');
  useEffect(() => { let on = true; setLoading(true); setLoadErr(''); let why = '';
    // Bağlantı anlık koparsa 2 kez daha dener (bekleme: 1,5 sn ve 4 sn)
    const load = async () => { for (const w of [0, 1500, 4000]) { if (w) await new Promise(r => setTimeout(r, w)); if (!on) return null; try { return await feasibilityData(code, ct, model); } catch (e) { console.error(e); why = String((e as Error)?.message ?? e).slice(0, 140); } } return null; };
    load().then(d => { if (!on) return; setLoading(false); if (!d) { setLoadErr(`Kayıtlı bilgiler ve resmî oranlar getirilemedi (3 deneme). Sayfayı yenileyip tekrar deneyin; sorun sürerse bu yazıyı bana iletin. Ayrıntı: ${why || 'bağlantı hatası'}`); return; } setData(d);
    const num = (x: number | null | undefined, dec = 2) => x == null ? '' : x.toLocaleString('tr-TR', { maximumFractionDigits: dec });
    const p = d.product, h: string[] = [];
    if (p?.price != null) h.push(`Birim fiyat: ${p.model} için son ithalat (${p.priceFrom})`);
    if (p?.upc || p?.ckg || p?.dims) h.push(`Koli bilgileri: ${p.model} ürün kartı${p.ckgEstimated ? ' (koli ağırlığı = birim ağırlık × koli içi adet, tahmini)' : ''}`);
    if (model && !p) h.push(`“${model}” ürünlerde kayıtlı değil; fiyat ve koli bilgilerini elle girin (ürünü kaydederseniz sonraki sorgularda otomatik gelir).`);
    if (d.fx) h.push(`Kur: TCMB döviz satış ${d.fx.date}`);
    if (d.costs.files) h.push(`Navlun ve masraflar: ${d.costs.files} geçmiş dosyanın ortalaması${d.costs.sameType ? ' (aynı konteyner tipi)' : ''}`);
    else h.push('Navlun ve masraflar: henüz geçmiş masraf kaydı yok (dosyaların Maliyet sekmesine girdikçe otomatik dolacak); şimdilik tekliflerinizi yazın.');
    // Damping / korunma: resmî listeden oran; birim kg/ton ise koli ağırlığından adet başına çevrilir
    let dmp = '', dmpu = 0; const ms = [...(d.measures?.damping ?? []), ...(d.measures?.korunma ?? [])];
    const kgU = p?.ckg && p?.upc ? p.ckg / p.upc : 0;
    for (const m of ms) {
      const r = parseRate(m.rate); if (!r) { h.push(`${m.kind === 'damping' ? 'Damping' : 'Korunma önlemi'} (${m.name}): “${m.rate}” otomatik hesaplanamadı, tutarı elle yazın`); continue; }
      if (r.pct != null) dmp = String(Math.max(Number(dmp.replace(',', '.') || 0), r.pct)).replace('.', ',');
      else if (r.per === 'adet') dmpu += r.usd!;
      else if ((r.per === 'kg' || r.per === 'ton') && kgU) dmpu += r.usd! * kgU / (r.per === 'ton' ? 1000 : 1);
      else h.push(`${m.kind === 'damping' ? 'Damping' : 'Korunma önlemi'} ${m.rate}: koli ağırlığı ve koli içi adet girilince adet başına çevirip “USD / adet” alanına yazın`);
      h.push(`${m.kind === 'damping' ? 'Damping' : 'Korunma önlemi'}: ${m.name} · Tebliğ ${m.ref ?? '—'} · ${m.rate} (resmî liste; firmaya özel oran yoksa en yüksek oran alındı)`);
    }
    setHints(h); if (d.errors?.length) setLoadErr('Şu bilgiler getirilemedi: ' + d.errors.join(' · '));
    setV(o => ({ ...o,
      price: o.price || num(p?.price), upc: o.upc || (p?.upc ? String(p.upc) : ''), ckg: o.ckg || num(p?.ckg, 1), dim: o.dim || (p?.dims ?? ''),
      fx: o.fx || num(d.fx?.rate, 4), fr: o.fr || num(d.costs.avgUsd?.navlun, 0), bank: o.bank || num(d.costs.avgUsd?.banka, 0) || '70',
      dmp: o.dmp || dmp, dmpu: o.dmpu || (dmpu ? dmpu.toLocaleString('tr-TR', { maximumFractionDigits: 3 }) : ''),
      gv: o.gv || (d.duty.gv?.pct != null ? String(d.duty.gv.pct).replace('.', ',') : ''), igv: o.igv || (d.duty.igv?.pct != null ? String(d.duty.igv.pct).replace('.', ',') : (d.duty.igvSet ? '0' : '')),
      ...Object.fromEntries(COSTS.map(([k]) => [k, o[k] || (d.costs.avg[k] ? f0(d.costs.avg[k]) : '')])) }));
  });
    return () => { on = false; }; }, [code, ct]);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  const inp = (k: string, l: string, ph = '') => <div><label htmlFor={`fz-${k}`}>{l}</label><input id={`fz-${k}`} className="fi" inputMode="decimal" value={v[k] ?? ''} placeholder={ph} onChange={set(k)} /></div>;

  const price = n(v.price), upc = Math.max(1, Math.round(n(v.upc) || 1)), ckg = n(v.ckg);
  const dim = String(v.dim).split(/[x×*\s]+/).map(s => n(s)).filter(Boolean);
  const cbm = dim.length === 3 ? dim[0] * dim[1] * dim[2] / 1e6 : 0;
  const c = CT[ct]; const byV = cbm ? Math.floor(c.cbm / cbm) : 0, byW = ckg ? Math.floor(c.kg / ckg) : Infinity;
  const cart = Math.min(byV, byW), units = cart * upc, fx = n(v.fx) || 0;
  const fob = units * price, fr = n(v.fr, true), ins = fob * n(v.ins) / 1000, bank = n(v.bank, true);
  const cif = fob + fr + ins, gv = cif * n(v.gv) / 100, igv = cif * n(v.igv) / 100;
  const tl = (k: string) => fx ? n(v[k], true) / fx : 0;
  const ag = tl('liman'), ant = tl('antrepo'), mus = tl('musavir'), tse = tl('tse'), nak = tl('nakliye'), oth = tl('diger');
  const dmA = cif * n(v.dmp) / 100 + units * n(v.dmpu);
  const kkdf = cif * n(v.kkdf) / 100;
  const kdvBase = cif + gv + igv + dmA + kkdf + ag + ant, kdv = kdvBase * 0.20;
  const land = fob + fr + ins + bank + gv + igv + dmA + kkdf + ag + ant + mus + tse + nak + oth, landK = land + kdv;
  // Gözetim: CIF birim kıymeti eşiğin altındaysa gözetim belgesi gerekir
  const goz = (data?.measures?.gozetim ?? []).map(g => {
    const th = parseRate(g.rate ? `${g.rate} $/${g.unit ?? ''}` : null); const per = g.unit?.toLowerCase() ?? '';
    const kg = cart * ckg; let mine: number | null = null;
    if (/adet|çift/.test(per)) mine = units ? cif / units : null; else if (/kg|kilogram|brüt/.test(per)) mine = kg ? cif / kg : null; else if (/ton/.test(per)) mine = kg ? cif / kg * 1000 : null;
    return { g, th: th?.usd ?? null, per, mine };
  });
  const ready = units > 0 && price > 0;
  const Row = ({ a, b, x, s, bold }: { a: string; b: string; x: number; s: string; bold?: boolean }) => <tr style={bold ? { background: 'var(--bg)' } : undefined}><td>{bold ? <b>{a}</b> : a}</td><td className="sml muted">{b}</td><td className="n" style={{ fontWeight: bold ? 800 : 600 }}>${f2(x)}{fx ? <div className="sml muted" style={{ fontWeight: 400 }}>₺{f0(x * fx)}</div> : null}</td><td className="sml">{s}</td></tr>;
  const gvSrc = data?.duty.gv ? `${data.duty.gv.set} · ${data.duty.gv.list}, Diğer Ülkeler sütunu` : data?.duty.gvSet ? 'Tabloda bu GTİP yok — oranı müşavirden alıp yazın' : 'Vergi tablosu yüklenmedi';
  const igvSrc = data?.duty.igv ? `${data.duty.igv.set} · ${data.duty.igv.list}, Diğer Ülkeler sütunu` : data?.duty.igvSet ? 'İGV listesinde yok (uygulanmaz)' : 'İGV tablosu yüklenmedi';

  return (<div className="feas">
    <h3 style={{ fontSize: 15.5, margin: '14px 0 4px' }}>1 konteyner maliyet fizibilitesi · <span className="mono">{code.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/, '$1.$2.$3.$4.$5')}</span> · Çin menşei</h3>
    <div className="form-grid feas-in">
      {inp('price', 'Birim fiyat (USD, FOB) *')}{inp('upc', 'Koli içi adet *')}{inp('ckg', 'Koli brüt ağırlık (kg)')}
      <div><label htmlFor="fz-dim">Koli ölçüsü (cm) E×B×Y *</label><input id="fz-dim" className="fi" value={v.dim} placeholder="ör. 105×36×40" onChange={set('dim')} /></div>
      <div><label htmlFor="fz-ct">Konteyner</label><select id="fz-ct" className="fi" value={ct} onChange={e => setCt(e.target.value as CK)}>{Object.entries(CT).map(([k, x]) => <option key={k} value={k}>{x.l}</option>)}</select></div>
      {inp('fx', 'Kur (1 USD = TL) *', 'ör. 42,80')}
      {inp('fr', 'Navlun (USD)')}{inp('ins', 'Sigorta (‰, mal bedeline)')}{inp('bank', 'Banka / transfer (USD)')}
      {COSTS.map(([k, l]) => <div key={k}>{inp(k, l)}</div>)}
      {inp('gv', 'Gümrük vergisi (%)')}{inp('igv', 'İlave gümrük vergisi (%)')}
      {inp('dmp', 'Damping / korunma (% CIF)')}{inp('dmpu', 'Damping / korunma (USD / adet)')}
      {inp('kkdf', 'KKDF (%, yalnız vadeli ödemede 6)', '0')}
    </div>
    {loading && <p className="sml muted">Resmî oranlar ve kayıtlı bilgiler getiriliyor…</p>}
    {loadErr && <div className="amsg e" role="alert">{loadErr}</div>}
    {hints.length > 0 && <ul className="sml muted" style={{ margin: '6px 0 0', paddingLeft: 18 }}>{hints.map(x => <li key={x}>Otomatik dolduruldu — {x}</li>)}</ul>}
    {checkId && saved && <p className="sml muted" style={{ margin: '4px 0 0' }}>Değerler bu sorgu kaydına kaydedildi ({saved}). Kayıtlardan açtığınızda aynen gelir.</p>}
    {data && !data.duty.gvSet && <div className="amsg e">Gümrük vergisi tablosu yüklenmedi. Bu sayfanın üstündeki “Vergi oranı tabloları” bölümünden yükleyin; o zamana kadar oranı elle yazabilirsiniz.</div>}
    {data?.duty.gv?.pct === null && !data.duty.gv.approx && <div className="amsg e">Bu GTİP için oran bileşik (ör. “{data.duty.gv.text}”). Yüzde olarak hesaplanamaz; müşavirle teyit edip yazın.</div>}
    {[data?.duty.gv?.approx && `Gümrük vergisi: ${data.duty.gv.approx}`, data?.duty.igv?.approx && `İlave gümrük vergisi: ${data.duty.igv.approx}`].filter(Boolean).map((t, i) => <div key={i} className="amsg w">{t as string}</div>)}
    {!ready ? <p className="sml" style={{ color: 'var(--rk)' }}>Hesap için birim fiyat, koli içi adet ve koli ölçüsünü girin{!fx ? '; TL masraflar için kuru da yazın' : ''}.</p> : <>
      <dl className="kv" style={{ marginTop: 12 }}><dt>Koli hacmi</dt><dd>{f2(cbm)} m³</dd><dt>Hacme göre</dt><dd>{f0(byV)} koli (kullanılabilir ~{c.cbm} m³)</dd><dt>Ağırlığa göre</dt><dd>{byW === Infinity ? '— (koli ağırlığı girilmedi)' : `${f0(byW)} koli (~${f0(c.kg)} kg)`}</dd><dt>Sığan</dt><dd>{f0(cart)} koli = <span style={{ color: 'var(--red)' }}>{f0(units)} adet</span> <span className="sml muted">({byW < byV ? 'ağırlık' : 'hacim'} sınırlıyor)</span></dd></dl>
      <div className="scroll"><table className="t"><thead><tr><th>Kalem</th><th>Hesap</th><th className="n">Tutar</th><th>Kaynak</th></tr></thead><tbody>
        <Row a="Mal bedeli (FOB)" b={`${f0(units)} adet × $${f2(price)}`} x={fob} s="Proforma" />
        <Row a="Navlun" b="konteyner başına" x={fr} s="Navlun teklifi" />
        <Row a="Sigorta" b={`${v.ins || 0}‰ × mal bedeli`} x={ins} s="Sigorta teklifi" />
        <Row a="Gümrük kıymeti (CIF)" b="mal + navlun + sigorta" x={cif} s="" bold />
        <Row a="Gümrük vergisi" b={`%${v.gv || 0} × CIF`} x={gv} s={gvSrc} />
        <Row a="İlave gümrük vergisi" b={`%${v.igv || 0} × CIF`} x={igv} s={igvSrc} />
 {dmA > 0 && <Row a="Damping / korunma önlemi" b={`${n(v.dmp) ? `%${v.dmp} × CIF` : ''}${n(v.dmp) && n(v.dmpu) ? ' + ' : ''}${n(v.dmpu) ? `${f0(units)} adet × $${v.dmpu}` : ''}`} x={dmA} s="Ticaret Bakanlığı yürürlükteki önlemler listesi" />}
        {kkdf > 0 && <Row a="KKDF" b={`%${v.kkdf} × CIF`} x={kkdf} s="Vadeli ithalat" />}
        <Row a="Gemi acentası, liman, THC, ordino" b="TL → USD" x={ag} s="Acenta faturası" />
        <Row a="Antrepo / ardiye" b="TL → USD" x={ant} s="Antrepo faturası" />
        <Row a="Gümrük müşaviri" b="TL → USD" x={mus} s="Müşavir faturası" />
        <Row a="TSE / TAREKS denetim" b="TL → USD" x={tse} s="Denetim ücreti" />
        <Row a="İç lojistik (liman → depo)" b="TL → USD" x={nak} s="Nakliye teklifi" />
        <Row a="Banka / transfer" b="" x={bank} s="Banka" />
        {oth > 0 && <Row a="Diğer" b="TL → USD" x={oth} s="" />}
        <Row a="KDV (ithalatta ödenir)"  b={`%20 × (CIF + GV + İGV${dmA ? ' + damping' : ''} + liman + antrepo)`} x={kdv} s="KDV Kanunu md. 21" />
        <Row a="Gümrükte ödenecek vergiler" b={`GV + İGV${dmA ? ' + damping' : ''}${kkdf ? ' + KKDF' : ''} + KDV`} x={gv + igv + dmA + kkdf + kdv} s="" bold />
      </tbody></table></div>
      {goz.map(({ g, th, per, mine }) => <div key={g.ref + g.listed} className={`gres ${th != null && mine != null ? (mine < th ? 'bad' : 'ok') : 'w'}`} style={{ marginTop: 10 }}>
        <h3>Gözetim (Tebliğ {g.ref}): {th != null && mine != null ? (mine < th ? 'GÖZETİM BELGESİ GEREKİR' : 'gözetim belgesi gerekmez') : 'eşiği kontrol edin'}</h3>
        <p className="sml" style={{ margin: 0 }}>{g.name} · eşik birim kıymet <b>{g.rate ?? '—'} USD/{g.unit ?? '?'}</b>{mine != null ? <> · sizin CIF birim kıymetiniz <b>{f2(mine)} USD/{per || '?'}</b></> : ' · birim kıymeti hesaplamak için koli ağırlığını girin'}. Eşiğin altındaki ithalatta Ticaret Bakanlığından gözetim belgesi alınır (e-Devlet / TPS-0964, belge 6 ay geçerli). <a href={g.url ?? '#'} target="_blank" rel="noopener noreferrer">Tebliğ</a></p></div>)}
      <div className="feas-sum">
        <div className="gres ok"><div className="sml muted">KDV indirilirse · konteyner maliyeti</div><b>${f0(land)}</b>{fx ? <div className="sml">₺{f0(land * fx)}</div> : null}<div className="sml" style={{ marginTop: 4 }}>Adet başı <b>${f2(land / units)}</b>{fx ? ` · ₺${f2(land / units * fx)}` : ''}</div><div className="sml muted">FOB'a göre +%{f2((land - fob) / fob * 100)}</div></div>
        <div className="gres bad"><div className="sml muted">KDV indirilemezse · konteyner maliyeti</div><b>${f0(landK)}</b>{fx ? <div className="sml">₺{f0(landK * fx)}</div> : null}<div className="sml" style={{ marginTop: 4 }}>Adet başı <b>${f2(landK / units)}</b>{fx ? ` · ₺${f2(landK / units * fx)}` : ''}</div><div className="sml muted">FOB'a göre +%{f2((landK - fob) / fob * 100)}</div></div>
        <div className="gres w"><div className="sml muted">Konteyner için gereken nakit</div><b>${f0(landK)}</b>{fx ? <div className="sml">₺{f0(landK * fx)}</div> : null}<div className="sml muted" style={{ marginTop: 4 }}>KDV dahil; KDV sonradan indirilse bile önce ödenir</div></div>
      </div>
      {!kkdf && <p className="sml muted">KKDF hesaba katılmadı: bedelin tamamının beyanname tescilinden önce ödendiği varsayıldı. Vadeli ödemede KKDF alanına 6 yazın.</p>}
      <p className="note">Konteyner kapasitesi yaklaşıktır; tedarikçinin yükleme planıyla teyit edin. Vergi oranları resmî tablolardan, damping/korunma ve gözetim bilgileri Ticaret Bakanlığı resmî listelerinden alınır; firmaya özel damping oranınız varsa alanı düzeltin. Son kontrolü müşavirinizle yapın.</p>
    </>}
  </div>);
}
