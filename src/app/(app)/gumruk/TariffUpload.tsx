'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

/** Resmî tarife cetveli zip dosyasını yükler. Dosya tarayıcıdan doğrudan sunucuya gider; başka yere gönderilmez. */
export default function TariffUpload({ suggest, startOpen, label }: { suggest: string; startOpen: boolean; label: string }) {
  const [open, setOpen] = useState(startOpen);
  const [name, setName] = useState(suggest); const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ e?: string; o?: string }>({});
  const router = useRouter();
  const go = async () => {
    if (!file) return setMsg({ e: 'Önce zip dosyasını seçin.' });
    setBusy(true); setMsg({});
    try {
      const r = await fetch(`/api/tarife?ad=${encodeURIComponent(name)}`, { method: 'POST', body: file, headers: { 'content-type': 'application/zip' } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) setMsg({ e: j.error || `Yükleme başarısız (${r.status})` });
      else { setMsg({ o: `Yüklendi: ${j.chapters} fasıl, ${j.leaf.toLocaleString('tr-TR')} GTİP. Kayıtlı ${j.checked} ürün yeniden kontrol edildi; ${j.alerts} üründe uyarı var.` }); setFile(null); router.refresh(); }
    } catch { setMsg({ e: 'Bağlantı hatası. Tekrar deneyin.' }); }
    setBusy(false);
  };
  return (<details style={{ marginTop: 8 }} open={open} onToggle={e => setOpen((e.target as HTMLDetailsElement).open)}><summary className="sml" style={{ cursor: 'pointer', fontWeight: 600 }}>{label}</summary><div style={{ marginTop: 10 }}>
    <ol className="sml" style={{ margin: '0 0 10px', paddingLeft: 18 }}>
      <li>Ticaret Bakanlığı sitesinde <a href="https://ticaret.gov.tr/gumruk-islemleri/mevzuat/cumhurbaskanligi-karari-bkk" target="_blank" rel="noopener noreferrer">Cumhurbaşkanlığı Kararı/BKK</a> sayfasını açın.</li>
      <li>“İstatistik Pozisyonlarına Bölünmüş Türk Gümrük Tarife Cetveli” satırında <b>Dosya indir (excel formatı)</b> bağlantısına basın (ör. “2026 TGTC.zip”).</li>
      <li>İnen zip dosyasını aşağıdan seçip yükleyin. Zip'i açmanıza gerek yok.</li>
    </ol>
    <div className="fl" style={{ alignItems: 'flex-end' }}>
      <div><label className="sml muted" htmlFor="tv">Sürüm adı</label><input id="tv" className="fi" value={name} onChange={e => setName(e.target.value)} /></div>
      <div><label className="sml muted" htmlFor="tf">Zip dosyası</label><input id="tf" className="fi" type="file" accept=".zip,application/zip" onChange={e => setFile(e.target.files?.[0] ?? null)} /></div>
      <button type="button" className="btn p" disabled={busy} onClick={go}>{busy ? 'Yükleniyor ve okunuyor…' : 'Cetveli yükle'}</button>
    </div>
    {msg.e && <div className="amsg e" role="alert">{msg.e}</div>}
    {msg.o && <div className="amsg o" role="status">{msg.o}</div>}
  </div></details>);
}
