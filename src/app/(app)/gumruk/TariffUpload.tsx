'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

type Kind = 'tgtc' | 'rejim' | 'igv';
const CFG: Record<Kind, { url: string; page: string; pageName: string; link: string; file: string; done: (j: Record<string, number>) => string }> = {
  tgtc: { url: '/api/tarife', page: 'https://ticaret.gov.tr/gumruk-islemleri/mevzuat/cumhurbaskanligi-karari-bkk', pageName: 'Cumhurbaşkanlığı Kararı/BKK', link: '“İstatistik Pozisyonlarına Bölünmüş Türk Gümrük Tarife Cetveli” satırında Dosya indir (excel formatı)', file: 'ör. “2026 TGTC.zip”',
    done: j => `Yüklendi: ${j.chapters} fasıl, ${j.leaf.toLocaleString('tr-TR')} GTİP. Kayıtlı ${j.checked} ürün yeniden kontrol edildi; ${j.alerts} üründe uyarı var.` },
  rejim: { url: '/api/vergi?tur=rejim', page: 'https://ticaret.gov.tr/ithalat/ithalat-mevzuati/ithalat-rejimi-karari-igv-karari-ve-ithalat-tebligleri/1-ithalat-rejimi-kararikarar-sayisi3350karar-metni-ve-tablolar-konsolide-edilmis-olup-gunceldir', pageName: 'İthalat Rejimi Kararı (konsolide)', link: 'sayfanın altındaki “Ekler için tıklayınız”', file: 'ör. “rejim 2026 (….).zip”',
    done: j => `Yüklendi: ${j.rows.toLocaleString('tr-TR')} GTİP için gümrük vergisi oranı.` },
  igv: { url: '/api/vergi?tur=igv', page: 'https://ticaret.gov.tr/ithalat/ithalat-mevzuati/ithalat-rejimi-karari-igv-karari-ve-ithalat-tebligleri/2-ithalatta-ilave-gumruk-vergisi-uygulanmasina-iliskin-karar-karar-sayisi-3351-karar-metni-ve-tablolar-konsolide-edilmis-olup-gunceldir', pageName: 'İlave Gümrük Vergisi Kararı (konsolide)', link: '“Ek-1, Ek-2 ve Ek-3 sayılı tabloları görmek için tıklayınız”', file: 'ör. “İGV.zip”',
    done: j => `Yüklendi: ${j.rows.toLocaleString('tr-TR')} GTİP için ilave gümrük vergisi oranı.` },
};

/** Resmî tablo zip dosyasını yükler. Dosya tarayıcıdan doğrudan sunucuya gider; başka yere gönderilmez. */
export default function TariffUpload({ suggest, startOpen, label, kind = 'tgtc' }: { suggest: string; startOpen: boolean; label: string; kind?: Kind }) {
  const c = CFG[kind];
  const [open, setOpen] = useState(startOpen);
  const [name, setName] = useState(suggest); const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ e?: string; o?: string }>({});
  const router = useRouter();
  const go = async () => {
    if (!file) return setMsg({ e: 'Önce zip dosyasını seçin.' });
    setBusy(true); setMsg({});
    try {
      const r = await fetch(`${c.url}${c.url.includes('?') ? '&' : '?'}ad=${encodeURIComponent(name)}`, { method: 'POST', body: file, headers: { 'content-type': 'application/zip' } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) setMsg({ e: j.error || `Yükleme başarısız (${r.status})` });
      else { setMsg({ o: c.done(j) }); setFile(null); router.refresh(); }
    } catch { setMsg({ e: 'Bağlantı hatası. Tekrar deneyin.' }); }
    setBusy(false);
  };
  return (<details style={{ marginTop: 8 }} open={open} onToggle={e => setOpen((e.target as HTMLDetailsElement).open)}><summary className="sml" style={{ cursor: 'pointer', fontWeight: 600 }}>{label}</summary><div style={{ marginTop: 10 }}>
    <ol className="sml" style={{ margin: '0 0 10px', paddingLeft: 18 }}>
      <li>Ticaret Bakanlığı sitesinde <a href={c.page} target="_blank" rel="noopener noreferrer">{c.pageName}</a> sayfasını açın.</li>
      <li>{c.link} bağlantısına basın ({c.file}).</li>
      <li>İnen dosyayı aşağıdan seçip yükleyin. Zip veya rar olabilir, açmanıza gerek yok.</li>
    </ol>
    <div className="fl" style={{ alignItems: 'flex-end' }}>
      <div><label className="sml muted" htmlFor={`tv-${kind}`}>Sürüm adı</label><input id={`tv-${kind}`} className="fi" value={name} onChange={e => setName(e.target.value)} /></div>
      <div><label className="sml muted" htmlFor={`tf-${kind}`}>Dosya (zip veya rar)</label><input id={`tf-${kind}`} className="fi" type="file" accept=".zip,.rar,application/zip" onChange={e => setFile(e.target.files?.[0] ?? null)} /></div>
      <button type="button" className="btn p" disabled={busy} onClick={go}>{busy ? 'Yükleniyor ve okunuyor…' : 'Tabloyu yükle'}</button>
    </div>
    {msg.e && <div className="amsg e" role="alert">{msg.e}</div>}
    {msg.o && <div className="amsg o" role="status">{msg.o}</div>}
  </div></details>);
}
