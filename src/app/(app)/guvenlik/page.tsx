import { requireUser, POLICY } from '@/lib/auth';
import { sql } from '@/lib/db';
import { ACTION_LABELS } from '@/lib/audit';
import { ChangePasswordForm } from '@/components/forms';
import { revokeSessionAction } from '@/app/actions';
import { latestFullBackup, backupDownloadReady, type FullBackup } from '@/lib/backup';

const fmt = (d: Date) => new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'Europe/Istanbul' }).format(d);
const device = (ua: string | null) => !ua ? '—' : /iPhone|Android/i.test(ua) ? 'Telefon' : /iPad|Tablet/i.test(ua) ? 'Tablet' : /Windows/i.test(ua) ? 'Windows bilgisayar' : /Mac OS/i.test(ua) ? 'Mac' : /Linux/i.test(ua) ? 'Linux bilgisayar' : 'Bilinmeyen cihaz';
const bad = new Set(['giris_basarisiz', 'kod_hatali', 'hesap_kilitlendi', 'yetkisiz_erisim']);

export default async function Page() {
  const me = await requireUser('guvenlik');
  const sessions = await sql`select id, created_at, last_seen_at, ip, user_agent, remember from sessions where user_id = ${me.id} and revoked_at is null and expires_at > now() and (remember or last_seen_at > now() - make_interval(mins => ${POLICY.idleMin})) order by last_seen_at desc`;
  const logs = await sql`select at, action, ip, user_agent, user_email from audit_log where user_id = ${me.id} or (user_id is null and lower(user_email) = ${me.email.toLowerCase()}) order by at desc limit 100`;
  const [pw] = await sql`select password_changed_at from users where id = ${me.id}`;
  // Ücretsiz Supabase planı sınırları: veritabanı 500 MB, belge deposu 1 GB.
  const [use] = await sql`select pg_database_size(current_database())::bigint as db, coalesce(sum(size_bytes + 33), 0)::bigint as files, count(*)::int as n from documents`;
  const gauges = [
    { name: 'Belge deposu', used: Number(use.files), limit: 1024 ** 3, note: `${use.n} belge` },
    { name: 'Veritabanı', used: Number(use.db), limit: 500 * 1024 ** 2, note: 'kayıtlar, işlem geçmişi' },
  ];
  // Son tam yedek ve son indirme (ayda bir OneDrive'a kopyalanması için hatırlatma)
  let full: FullBackup | null = null, fullErr = false;
  if (me.role === 'yonetici') { try { full = await latestFullBackup(); } catch { fullErr = true; } }
  const [dl] = me.role === 'yonetici' ? await sql`select max(at) as at from audit_log where action = 'yedek_indirildi'` : [{ at: null }];
  const daysSince = dl?.at ? Math.floor((Date.now() - new Date(dl.at).getTime()) / 86_400_000) : null;
  const mb = (b: number) => b < 1024 ** 3 ? `${(b / 1024 ** 2).toFixed(b < 10 * 1024 ** 2 ? 1 : 0)} MB` : `${(b / 1024 ** 3).toFixed(2)} GB`;
  return (<>
    <div className="ph"><div><h1>Güvenlik ve yedek</h1><p>Hesabınız, açık oturumlarınız ve işlem geçmişi.</p></div></div>
    <div className="g2" style={{ marginBottom: 16 }}>
      <div className="card"><h2>Şifre değiştir</h2><p className="sml muted" style={{ marginTop: -6 }}>Son değişiklik: {fmt(pw.password_changed_at)}. Değiştirdiğinizde diğer tüm oturumlar kapanır ve e-postanıza bildirim gelir.</p><ChangePasswordForm /></div>
      <div className="card"><h2>Açık oturumlar</h2><div className="scroll"><table className="t"><thead><tr><th>Cihaz</th><th>IP</th><th>Son işlem</th><th></th></tr></thead><tbody>
        {sessions.map(s => <tr key={s.id}><td>{device(s.user_agent)}{s.id === me.sessionId && <> <span className="pill ok">Bu cihaz</span></>}{s.remember && <> <span className="pill n" title="Çıkış yapılana kadar açık kalır">Açık kalır</span></>}</td><td className="sml">{s.ip}</td><td className="sml">{fmt(s.last_seen_at)}</td>
          <td>{s.id !== me.sessionId && <form action={revokeSessionAction}><input type="hidden" name="id" value={s.id} /><button className="btn sm">Kapat</button></form>}</td></tr>)}
      </tbody></table></div>
      <h2 style={{ marginTop: 22 }}>Kullanılan alan</h2>
      {gauges.map(g => { const pct = Math.min(100, g.used / g.limit * 100); const tone = pct >= 80 ? 'var(--red, #c8102e)' : pct >= 60 ? '#d08a00' : '#2e7d32'; return (
        <div key={g.name} style={{ marginBottom: 12 }}>
          <div className="sml" style={{ display: 'flex', justifyContent: 'space-between' }}><b>{g.name}</b><span>{mb(g.used)} / {mb(g.limit)} · %{pct < 1 ? pct.toFixed(1) : pct.toFixed(0)}</span></div>
          <div role="meter" aria-label={g.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} style={{ height: 8, background: '#e6e6e6', borderRadius: 4, overflow: 'hidden', marginTop: 4 }}><div style={{ width: `${Math.max(pct, 0.5)}%`, height: '100%', background: tone }} /></div>
          <div className="sml muted">{g.note}{pct >= 80 && ' — sınıra yaklaşıldı: Supabase Pro planına geçmenin zamanı.'}</div>
        </div>); })}
      <h2 style={{ marginTop: 22 }}>Yedekleme</h2>
      <p className="sml muted" style={{ margin: 0 }}>Her gece 02:17’de veritabanı ve belge dosyaları şifreli olarak Supabase dışına yedeklenir ve yedeğin açılabildiği otomatik denetlenir. Belgeler haftada bir tümüyle, diğer geceler yalnızca yeni eklenenler yedeklenir. Yedekler 90 gün saklanır.</p>
      {me.role === 'yonetici' && <div style={{ marginTop: 12, padding: 12, border: '1px solid #e2e2e2', borderRadius: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}><b className="sml">Kendi kopyanız (OneDrive)</b><a className="btn sm" href="/guvenlik/geri-yukleme">Geri yükleme ve kurtarma →</a></div>
        {!backupDownloadReady() ? <p className="sml muted" style={{ margin: '4px 0 0' }}>İndirme düğmesi henüz ayarlanmadı.</p>
          : fullErr ? <p className="sml muted" style={{ margin: '4px 0 0' }}>Yedek bilgisi şu an alınamadı; biraz sonra sayfayı yenileyin.</p>
          : !full ? <p className="sml muted" style={{ margin: '4px 0 0' }}>Henüz tam yedek yok. İlk tam yedek bu hafta içinde oluşacak.</p>
          : <>
            <p className="sml" style={{ margin: '4px 0 8px' }}>Son tam yedek: <b>{fmt(new Date(full.createdAt))}</b> · {mb(full.bytes)} · veritabanı ve tüm belgeler, şifreli</p>
            <a className="btn" href="/api/yedek/indir" download>Son yedeği indir</a>
            <p className="sml muted" style={{ margin: '8px 0 0' }}>İnen <b>tam-yedek.zip</b> dosyasını bilgisayarınızdaki OneDrive klasörüne kaydedin; aynı adla kaydedip eskisinin üzerine yazın. Dosya şifreli olduğu için anahtarlar olmadan açılamaz.</p>
          </>}
        <p className="sml" style={{ margin: '8px 0 0', color: daysSince === null || daysSince > 30 ? '#c8102e' : undefined }}>
          {daysSince === null ? 'Henüz hiç indirmediniz.' : daysSince === 0 ? 'Son indirme: bugün.' : `Son indirme: ${daysSince} gün önce.`}{(daysSince === null || daysSince > 30) && ' Ayda bir indirmeniz önerilir.'}
        </p>
      </div>}</div>
    </div>
    <div className="card"><h2>İşlem geçmişi (son 100)</h2><p className="sml muted" style={{ marginTop: -6 }}>Bu kayıtlar değiştirilemez ve silinemez.</p><div className="scroll"><table className="t"><thead><tr><th>Zaman</th><th>İşlem</th><th>IP</th><th>Cihaz</th></tr></thead><tbody>
      {logs.map((l, i) => <tr key={i}><td className="sml" style={{ whiteSpace: 'nowrap' }}>{fmt(l.at)}</td><td>{bad.has(l.action) ? <span className="pill r">{ACTION_LABELS[l.action] ?? l.action}</span> : ACTION_LABELS[l.action] ?? l.action}</td><td className="sml">{l.ip ?? '—'}</td><td className="sml">{device(l.user_agent)}</td></tr>)}
    </tbody></table></div></div>
  </>);
}
