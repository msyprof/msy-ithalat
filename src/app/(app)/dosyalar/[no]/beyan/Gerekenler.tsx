import UploadButton from '@/components/UploadButton';
import { dirKey } from '@/lib/directives';
import type { CustomsPack } from '@/lib/customs-docs';
import Link from 'next/link';
import SilBtn from '@/components/SilBtn';
import Karar from './Karar';

type Doc = { id: string; original_name: string; doc_type: string; source_path: string | null; ai_status: string; item_models: string[] | null };
const AD: Record<string, [string, string]> = {
  '2006/42': ['Makine güvenliği test raporu', 'Raporda EN 62841 (veya ürüne ait EN ISO) standartları yazar.'],
  '2014/30': ['EMC test raporu veya sertifikası', 'Üzerinde EN IEC 55014-1 ve 55014-2 yazar.'],
  '2011/65': ['RoHS test raporu', 'Üzerinde RoHS, IEC 62321 veya EN IEC 63000 yazar.'],
  '2014/35': ['Alçak gerilim (LVD) test raporu', 'Üzerinde EN 60335 veya EN 62368 yazar.'],
  '2000/14': ['Gürültü ölçüm raporu', 'Ses gücü (LwA) değerleri ve 2000/14 yazar.'],
  '2016/1628': ['Motor emisyon (AB tip onay) belgesi', 'Motorun 2016/1628 tip onay numarası yazar.'],
};
type Row = { k: string; type: string; name: string; hint: string; kim: string; models: string[]; dir?: string; kind?: 'urun' | 'koli'; mark?: string };
const ADIM: [RegExp, string, string][] = [   // gümrük/TSE listesindeki adım → belge türü
  [/^Ticari fatura/, 'CI', 'Ticari fatura (Commercial Invoice)'], [/^Fatura veya proforma/, 'CI', 'Ticari fatura (Commercial Invoice)'], [/^Çeki listesi/, 'PL', 'Çeki listesi (Packing List)'], [/onşimento/, 'BL', 'Konşimento (Bill of Lading)'],
  [/^Varış ihbarı/, 'VI', 'Varış ihbarı'], [/^Sigorta/, 'SG', 'Sigorta poliçesi'], [/^Ödeme belgeleri/, 'BD', 'Ödeme dekontu'], [/^Menşe/, 'MS', 'Menşe şahadetnamesi'],
  [/^Navlun/, 'EK', 'Navlun faturası'], [/laboratuvar raporu/, 'EK', 'Akü laboratuvar raporu (zararlı madde)'], [/MSDS/, 'TR', 'Akü MSDS ve UN 38.3 özeti'], [/^Çevre Uyum/, 'EK', 'Çevre Uyum İzni'], [/^Gözetim/, 'EK', 'Gözetim belgesi'], [/Ön İzni$/, 'EK', 'İthalat Denetim Ön İzni'], [/kılavuz/, 'EK', 'Türkçe kullanım kılavuzu ve garanti belgesi'],
];
const slug = (s: string) => s.toLocaleLowerCase('tr').replace(/[^a-zçğıöşü0-9]+/g, '-').slice(0, 40);

/** Dosyadaki bütün eksikler: her belge için ayrı satır ve kendi yükleme düğmesi. */
export default function Gerekenler({ no, P, docs, kararlar, adres, eta, status, yalniz }: { no: string; P: CustomsPack; docs: Doc[]; kararlar: string[]; adres: boolean; eta: boolean; status: number; yalniz?: boolean }) {
  const has = (t: string) => docs.some(d => d.doc_type === t), var_ = (m: string) => kararlar.includes('belgem:' + m) || docs.some(d => d.source_path === 'istenen:' + m);
  const zor: Row[] = [], belki: Row[] = [], seen = new Set<string>();
  for (const s of [...P.tse, ...P.bat, ...P.ekstra, ...P.gumruk]) {
    const a = ADIM.find(x => x[0].test(s.title)); if (!a || seen.has(a[1] + a[2]) || s.status === 'var' || s.status === 'gerekmez') continue; seen.add(a[1] + a[2]);
    const mark = slug(a[2]);
    if (a[1] === 'BD') { for (const [t, n] of [['KD', 'Kapora dekontu'], ['BD', 'Bakiye dekontu']]) if (!has(t)) (t === 'BD' ? belki : zor).push({ k: t, type: t, name: n, hint: s.why, kim: 'Bankanız', models: [] }); continue; }
    if (s.status === 'kontrol') { if (!var_(mark)) belki.push({ k: mark, type: a[1], name: a[2], hint: s.why, kim: '', models: [], mark }); }
    else (a[1] === 'VI' && status < 3 ? belki : zor).push({ k: a[1], type: a[1], name: a[2], hint: s.why, kim: a[1] === 'VI' ? 'Acenta' : a[1] === 'SG' ? 'Sigortacınız' : a[1] === 'BL' ? 'Fabrika veya acenta' : 'Fabrika', models: [] });
  }
  for (const x of P.drafts.filter(y => !y.optional)) {
    if (x.unsigned.length) zor.push({ k: 'UB' + x.draft.key, type: 'UB', name: 'İmzalı declaration', hint: 'Fabrikanın yüklemeden önce imzalayıp kaşelediği belge.', kim: x.draft.productName, models: x.unsigned });
    const ev = x.draft.evidence.filter(e => e.status === 'yok' || e.status === 'kismi'), noCe = P.slots.filter(m => x.draft.models.includes(m.model) && !m.slots.CE.docs.length && !m.slots.CE.pending && !m.slots.CE.opt).map(m => m.model), emc = ev.find(e => dirKey(e.dir) === '2014/30');
    for (const e of ev) { const a = AD[dirKey(e.dir)]; zor.push({ k: e.dir + x.draft.key, type: e === emc && e.missing.every(m => noCe.includes(m)) ? 'CE' : 'TR', name: a?.[0] ?? `${e.name} belgesi`, hint: a?.[1] ?? e.ask, kim: x.draft.productName, models: e.missing, dir: dirKey(e.dir), mark: dirKey(e.dir) }); }
    const kalan = noCe.filter(m => !emc?.missing.includes(m)); if (kalan.length) zor.push({ k: 'CE' + x.draft.key, type: 'CE', name: 'CE sertifikası', hint: 'Üzerinde bu modellerin yazdığı sertifika.', kim: x.draft.productName, models: kalan });
  }
  for (const z of ['urun', 'koli'] as const) for (const m of P.slots) if (!m.slots[z].docs.length && !m.slots[z].pending && !m.slots[z].opt) zor.push({ k: z + m.model, type: 'ET', kind: z, name: z === 'urun' ? 'Ürün etiketi fotoğrafı' : 'Koli etiketi fotoğrafı', hint: z === 'urun' ? 'CE işareti, üretici, ithalatçı, model ve yapım yılı okunmalı.' : 'Kolinin üzerindeki etiketin net fotoğrafı.', kim: 'Model', models: [m.model] });
  const bilgi = [!adres && 'İthalatçı adresiniz boş. Declaration sayfasındaki “İthalatçı” bölümüne yazıp kaydedin.', !eta && 'Tahmini varış tarihi (ETA) girilmemiş. Dosya bilgilerinden girin.', P.missingGtip.length > 0 && `GTİP’i olmayan kalem: ${P.missingGtip.join(', ')}. “Ürün kalemleri” sekmesinden girin.`].filter(Boolean) as string[];
  const satir = (r: Row, i: number) => {
    const gelen = r.dir ? docs.filter(d => d.source_path === 'istenen:' + r.dir && (d.item_models ?? []).some(m => r.models.includes(m))) : [];
    return (<tr key={r.k}><td><b>{i + 1}. {r.name}</b> <span className="sml">{r.kim}{r.models.length ? `: ${r.models.join(', ')}` : ''}</span><div className="sml muted">{r.hint}</div>
      {gelen.map(d => <div key={d.id} className="sml" style={{ color: d.ai_status === 'okundu' || d.ai_status === 'hata' ? 'var(--rk)' : undefined }}><a href={`/belgeler/${d.id}`}>{d.original_name}</a>: {d.ai_status === 'okundu' ? 'okundu, ama bu konunun raporu olduğu anlaşılmadı veya rapor eksik. Doğru belgeyi yükleyin.' : d.ai_status === 'hata' ? 'okunamadı. Belgenin sayfasından yeniden okutun.' : 'okunuyor.'} <SilBtn id={d.id} name={d.original_name} back={`/dosyalar/${no}/beyan`} /></div>)}</td>
      <td><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}><UploadButton no={no} type={r.type} models={r.models} kind={r.kind} konu={r.mark ? 'istenen:' + r.mark : undefined} label="Yükle" primary aria={`${r.name} ${r.models.join(', ')} yükle`} />{r.mark && <Karar no={no} k={'belgem:' + r.mark} label={r.dir ? 'Belge bende var' : 'Bende var / gerekmiyor'} />}</div></td></tr>);
  };
  // Üç başlık: fabrikadan gelecek uygunluk belgeleri, ticari ve gümrük belgeleri, etiketler
  const uyg = zor.filter(r => ['UB', 'TR', 'CE'].includes(r.type)), et = zor.filter(r => r.type === 'ET'), tic = zor.filter(r => !uyg.includes(r) && !et.includes(r));
  const bolum = (ad: string, l: Row[], acik: boolean) => l.length > 0 && <details open={acik}><summary><b>{ad}</b> <span className="pill w">{l.length} eksik</span></summary><table className="t"><tbody>{l.map(satir)}</tbody></table></details>;
  return (<section className="card no-print gerek"><h2>Yüklemeniz gerekenler {zor.length ? <span className="pill w">{zor.length} belge eksik</span> : <span className="pill ok">Belgeler tamam</span>}</h2>
    {bilgi.map(b => <div key={b} className="amsg w" style={{ maxWidth: 'none', marginTop: 0, marginBottom: 8 }}>{b}</div>)}
    {zor.length > 0 && <><p className="sml" style={{ marginTop: 0 }}>Her satırda istenen belgeyi yükleyin; sistem okuyup listeden düşürür. Tek rapor birkaç ürünü kapsıyorsa aynı dosyayı o ürünlerin satırında da seçin, ikinci kez kaydedilmez.</p>
      {bolum('Declaration, CE ve test raporları', uyg, true)}{yalniz ? tic.length + et.length > 0 && <p className="sml">Dosyada {tic.length + et.length} eksik daha var (fatura, dekont, etiket gibi). <Link href={`/dosyalar/${no}?sekme=tse`}>Tam listeyi aç</Link></p> : <>{bolum('Ticari ve gümrük belgeleri', tic, true)}{bolum('Etiket fotoğrafları', et, et.length < 7)}</>}
      {zor.some(r => r.dir) && <p className="sml muted">“Belge bende var” derseniz bu dosyadaki bütün ürünlerde o konunun uyarısı kapanır. Denetimde istenirse belgeyi göstermeniz gerekir.</p>}</>}
    {!yalniz && belki.length > 0 && <details><summary className="sml" style={{ cursor: 'pointer', fontWeight: 600 }}>Duruma göre gerekebilecekler ({belki.length})</summary><p className="sml muted">Sistem bunların gerekip gerekmediğini kesin bilemez; müşavirinize sorun.</p><table className="t"><tbody>{belki.map(satir)}</tbody></table></details>}
  </section>);
}
