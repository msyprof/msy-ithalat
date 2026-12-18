'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import ActionForm from '@/components/ActionForm';
import { startSafeJob, requestRestoreCode, confirmRestore, saveKeyChecklist } from './actions';

type Run = { id: number; kind: string; artifact_date: string | null; status: string; result: Record<string, any> | null; message: string | null; requested_email: string | null; gh_run_url: string | null; created_at: string; finished_at: string | null };
const dt = (s: string | null) => s ? new Date(s).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
const day = (s: string) => new Date(s).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric' });
const mb = (b: number) => (b / 1024 / 1024).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' MB';
const KIND: Record<string, string> = { deneme: 'Yedek denemesi', tatbikat: 'Aylık tatbikat', belge_tamamla: 'Eksik belgeleri tamamlama', geri_yukle: 'Geri yükleme' };
const ST: Record<string, [string, string]> = { bekliyor: ['w', 'Sırada'], calisiyor: ['w', 'Çalışıyor'], bitti: ['ok', 'Başarılı'], hata: ['r', 'Sorun var'] };

export default function RestorePanel({ backups, listErr, sel, runs, lastDrill, keys, checked }: {
  backups: { id: number; createdAt: string; bytes: number }[]; listErr: string; sel: number; runs: Run[];
  lastDrill: { status: string; at: string; message: string | null } | null;
  keys: { k: string; what: string; where: string; critical?: boolean }[]; checked: { keys?: string[]; at?: string; by?: string } | null;
}) {
  const router = useRouter();
  const [id, setId] = useState(sel);
  const [danger, setDanger] = useState(false);
  const running = runs.some(r => r.status === 'bekliyor' || r.status === 'calisiyor');
  // İşlem sürerken sayfa 15 saniyede bir kendini yeniler
  useEffect(() => { if (!running) return; const t = setInterval(() => router.refresh(), 15000); return () => clearInterval(t); }, [running, router]);
  const b = backups.find(x => x.id === id);
  const drillOld = !lastDrill || Date.now() - Date.parse(lastDrill.at) > 40 * 864e5;

  return (<div style={{ display: 'grid', gap: 16 }}>
    <div className={`gres ${!lastDrill ? 'w' : lastDrill.status === 'bitti' && !drillOld ? 'ok' : lastDrill.status === 'hata' ? 'bad' : 'w'}`} style={{ margin: 0 }}>
      <h3>Kurtarma tatbikatı: {!lastDrill ? 'henüz yapılmadı' : lastDrill.status === 'bitti' ? `başarılı (${dt(lastDrill.at)})` : lastDrill.status === 'hata' ? `sorun bulundu (${dt(lastDrill.at)})` : 'sürüyor'}</h3>
      <p className="sml" style={{ margin: 0 }}>{lastDrill?.message ?? 'Her ayın 3’ünde sistem son tam yedeği boş bir veritabanına gerçekten geri yükler, programın güncel sürümünü üstüne kurar ve kayıt sayılarını canlıyla karşılaştırır. İsterseniz aşağıdan şimdi deneyebilirsiniz.'}</p>
    </div>

    <div className="card"><h2>1. Yedekler</h2>
      {listErr ? <div className="amsg e">{listErr}</div> : !backups.length ? <p className="muted">Henüz tam yedek yok. Tam yedek haftada bir (pazar gecesi) alınır.</p> :
        <div className="scroll"><table className="t"><thead><tr><th></th><th>Tarih</th><th>Boyut</th><th>İçerik</th></tr></thead><tbody>
          {backups.map(x => <tr key={x.id} onClick={() => setId(x.id)} style={{ cursor: 'pointer', background: x.id === id ? '#fff5f5' : undefined }}>
            <td><input type="radio" name="yedek" checked={x.id === id} onChange={() => setId(x.id)} aria-label={dt(x.createdAt)} /></td>
            <td><b>{dt(x.createdAt)}</b></td><td>{mb(x.bytes)}</td><td className="sml">veritabanı + tüm belgeler + program kodu, şifreli</td></tr>)}
        </tbody></table></div>}
      {b && <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12, alignItems: 'flex-start' }}>
        <ActionForm action={startSafeJob} submit="Bu yedeği dene (canlıya dokunmaz)"><input type="hidden" name="kind" value="deneme" /><input type="hidden" name="artifact_id" value={b.id} /></ActionForm>
        <ActionForm action={startSafeJob} submit="Eksik belge dosyalarını bu yedekten tamamla"><input type="hidden" name="kind" value="belge_tamamla" /><input type="hidden" name="artifact_id" value={b.id} /></ActionForm>
        <button type="button" className="btn" style={{ borderColor: 'var(--rk)', color: 'var(--rk)' }} onClick={() => setDanger(!danger)}>Veritabanını bu yedeğe döndür…</button>
      </div>}
      <p className="sml muted">“Dene”: yedek geçici bir veritabanına açılır, canlı sisteme hiçbir şey yazılmaz. “Eksik belgeleri tamamla”: yalnızca depoda kaybolmuş belge dosyalarını geri koyar, var olanların üzerine yazmaz.</p>
    </div>

    {danger && b && <div className="card" style={{ borderColor: 'var(--rk)' }}>
      <h2 style={{ color: 'var(--rk)' }}>Veritabanını {dt(b.createdAt)} tarihli yedeğe döndür</h2>
      <p className="sml">Bu işlem <b>{dt(b.createdAt)}</b> tarihinden sonra girilen bütün kayıtları (dosyalar, ödemeler, belge kayıtları, kullanıcı değişiklikleri) geri alır. Başlamadan önce şu anki hâlin yedeği otomatik alınır ve 90 gün saklanır; yanlış yedek seçilirse ona geri dönülebilir. İşlem 5-10 dakika sürer, bu sırada site kısa süre hata verebilir. Önce “Bu yedeği dene” ile içeriğini kontrol etmeniz önerilir.</p>
      <ActionForm action={requestRestoreCode} submit="1. E-postama onay kodu gönder"><input type="hidden" name="artifact_id" value={b.id} /></ActionForm>
      <div style={{ marginTop: 12 }}><ActionForm action={confirmRestore} submit="2. Geri yüklemeyi başlat" confirm="Veritabanı seçilen yedeğe döndürülecek. Emin misiniz?">
        <input type="hidden" name="artifact_id" value={b.id} />
        <div className="form-grid">
          <div><label htmlFor="rk-code">E-postadaki kod</label><input id="rk-code" name="code" className="fi" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required /></div>
          <div><label htmlFor="rk-onay">Onay için yedeğin tarihini yazın: <b>{day(b.createdAt)}</b></label><input id="rk-onay" name="onay" className="fi" placeholder={day(b.createdAt)} required /></div>
        </div>
      </ActionForm></div>
    </div>}

    <div className="card"><h2>2. İşlem geçmişi {running && <span className="pill w">sürüyor, sayfa kendini yeniliyor</span>}</h2>
      {!runs.length ? <p className="muted">Henüz yedek işlemi yapılmadı.</p> : runs.map(r => <details key={r.id} className="run" open={r === runs[0]}>
        <summary><span className={'pill ' + ST[r.status][0]}>{ST[r.status][1]}</span> <b>{KIND[r.kind]}</b> · {dt(r.created_at)}{r.artifact_date ? <> · yedek: {dt(r.artifact_date)}</> : null} · <span className="muted">{r.requested_email}</span></summary>
        {r.message && <p className="sml" style={{ margin: '6px 0' }}>{r.message}</p>}
        {r.result?.tablolar && <div className="scroll"><table className="t"><thead><tr><th>Kayıt</th>{'canli' in r.result.tablolar[0] ? <><th className="n">Yedekte</th><th className="n">Şu an sistemde</th></> : <><th className="n">Önce</th><th className="n">Sonra</th></>}</tr></thead><tbody>
          {r.result.tablolar.map((t: any) => <tr key={t.t}><td>{t.ad}</td>{'canli' in t ? <><td className="n">{t.yedek ?? '—'}</td><td className="n">{t.canli ?? '—'}</td></> : <><td className="n">{t.once ?? '—'}</td><td className="n">{t.sonra ?? '—'}</td></>}</tr>)}
        </tbody></table></div>}
        {r.result && 'belge_dosyasi' in r.result && <p className="sml">Yedekteki belge dosyası: <b>{r.result.belge_dosyasi}</b> · yedekteki belge kaydı: <b>{r.result.belge_kaydi}</b> · dosyası eksik: <b>{r.result.eksik_dosya}</b> · program güncel sürümüyle yedeğin üstüne kuruldu: <b>{r.result.program_kuruldu ? 'evet' : 'hayır'}</b></p>}
        {r.gh_run_url && <a className="sml" href={r.gh_run_url} target="_blank" rel="noopener noreferrer">Teknik ayrıntı (GitHub)</a>}
      </details>)}
    </div>

    <div className="card"><h2>3. Anahtar kontrol listesi</h2>
      <p className="sml">Site tamamen çökerse yeniden kurmak için <b>yedek dosyası + bu anahtarlar</b> gerekir. Anahtarlar yedek dosyasının içinde değildir ve sistem bunları göstermez. Her birini bulunduğu yerden kopyalayıp şifre yöneticisine ya da kasadaki kâğıda yazın, sonra işaretleyin. <b>Kırmızı olanlar yeniden üretilemez</b>: kaybolursa yedekler açılamaz.</p>
      <ActionForm action={saveKeyChecklist} submit="Kaydet">
        <div className="scroll"><table className="t"><thead><tr><th>Kasada</th><th>Ad</th><th>Ne işe yarar</th><th>Nerede bulunur</th></tr></thead><tbody>
          {keys.map(x => <tr key={x.k}><td><input type="checkbox" name="k" value={x.k} defaultChecked={checked?.keys?.includes(x.k)} aria-label={x.k} /></td>
            <td className="mono"><b style={{ color: x.critical ? 'var(--rk)' : undefined }}>{x.k}</b></td><td className="sml">{x.what}{x.critical ? <div style={{ color: 'var(--rk)' }}>Yeniden üretilemez</div> : null}</td><td className="sml">{x.where}</td></tr>)}
        </tbody></table></div>
        {checked?.at && <p className="sml muted">Son güncelleme: {dt(checked.at)} · {checked.by}</p>}
      </ActionForm>
    </div>

    <div className="card"><h2>4. Site tamamen çökerse</h2>
      <ol className="sml" style={{ lineHeight: 1.6 }}>
        <li>“Güvenlik ve yedek” sayfasından ayda bir <b>tam-yedek.zip</b> indirip OneDrive’a kaydedin. İçinde veritabanı, tüm belgeler, <b>programın kodu</b> ve adım adım <b>YENIDEN-KURULUM.txt</b> kılavuzu vardır.</li>
        <li>Yukarıdaki anahtarları kasada tutun (yedek dosyasıyla aynı yerde değil).</li>
        <li>Çökme olursa: kılavuzdaki adımlarla yeni Supabase ve Netlify hesabı açılır, program kodu yüklenir, anahtarlar girilir, yedek geri yüklenir, alan adı (import.msyprofessional.com) yeni siteye yönlendirilir. Teknik bilgisi olan biri bunu 1-2 saatte yapar.</li>
        <li>Aylık tatbikat yedeğin gerçekten açılıp programın üstüne kurulabildiğini her ay kontrol eder; sorun çıkarsa panelde uyarı görürsünüz.</li>
      </ol>
    </div>
  </div>);
}
