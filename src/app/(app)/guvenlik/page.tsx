import { requireUser, POLICY } from '@/lib/auth';
import { sql } from '@/lib/db';
import { ACTION_LABELS } from '@/lib/audit';
import { ChangePasswordForm } from '@/components/forms';
import { revokeSessionAction } from '@/app/actions';

const fmt = (d: Date) => new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'Europe/Istanbul' }).format(d);
const device = (ua: string | null) => !ua ? '—' : /iPhone|Android/i.test(ua) ? 'Telefon' : /iPad|Tablet/i.test(ua) ? 'Tablet' : /Windows/i.test(ua) ? 'Windows bilgisayar' : /Mac OS/i.test(ua) ? 'Mac' : /Linux/i.test(ua) ? 'Linux bilgisayar' : 'Bilinmeyen cihaz';
const bad = new Set(['giris_basarisiz', 'kod_hatali', 'hesap_kilitlendi', 'yetkisiz_erisim']);

export default async function Page() {
  const me = await requireUser('guvenlik');
  const sessions = await sql`select id, created_at, last_seen_at, ip, user_agent from sessions where user_id = ${me.id} and revoked_at is null and expires_at > now() and last_seen_at > now() - make_interval(mins => ${POLICY.idleMin}) order by last_seen_at desc`;
  const logs = await sql`select at, action, ip, user_agent, user_email from audit_log where user_id = ${me.id} or (user_id is null and lower(user_email) = ${me.email.toLowerCase()}) order by at desc limit 100`;
  const [pw] = await sql`select password_changed_at from users where id = ${me.id}`;
  return (<>
    <div className="ph"><div><h1>Güvenlik ve yedek</h1><p>Hesabınız, açık oturumlarınız ve işlem geçmişi.</p></div></div>
    <div className="g2" style={{ marginBottom: 16 }}>
      <div className="card"><h2>Şifre değiştir</h2><p className="sml muted" style={{ marginTop: -6 }}>Son değişiklik: {fmt(pw.password_changed_at)}. Değiştirdiğinizde diğer tüm oturumlar kapanır ve e-postanıza bildirim gelir.</p><ChangePasswordForm /></div>
      <div className="card"><h2>Açık oturumlar</h2><div className="scroll"><table className="t"><thead><tr><th>Cihaz</th><th>IP</th><th>Son işlem</th><th></th></tr></thead><tbody>
        {sessions.map(s => <tr key={s.id}><td>{device(s.user_agent)}{s.id === me.sessionId && <> <span className="pill ok">Bu cihaz</span></>}</td><td className="sml">{s.ip}</td><td className="sml">{fmt(s.last_seen_at)}</td>
          <td>{s.id !== me.sessionId && <form action={revokeSessionAction}><input type="hidden" name="id" value={s.id} /><button className="btn sm">Kapat</button></form>}</td></tr>)}
      </tbody></table></div>
      <h2 style={{ marginTop: 22 }}>Yedekleme</h2>
      <p className="sml muted" style={{ margin: 0 }}>Geliştirme döneminde örnek veriler şifreli yedek betiğiyle yedekleniyor ve geri yükleme test ediliyor. Gerçek veriye geçmeden önce Supabase Pro’nun günlük yedekleri ve farklı bir firmadaki ek yedek açılacak; durumları burada görünecek.</p></div>
    </div>
    <div className="card"><h2>İşlem geçmişi (son 100)</h2><p className="sml muted" style={{ marginTop: -6 }}>Bu kayıtlar değiştirilemez ve silinemez.</p><div className="scroll"><table className="t"><thead><tr><th>Zaman</th><th>İşlem</th><th>IP</th><th>Cihaz</th></tr></thead><tbody>
      {logs.map((l, i) => <tr key={i}><td className="sml" style={{ whiteSpace: 'nowrap' }}>{fmt(l.at)}</td><td>{bad.has(l.action) ? <span className="pill r">{ACTION_LABELS[l.action] ?? l.action}</span> : ACTION_LABELS[l.action] ?? l.action}</td><td className="sml">{l.ip ?? '—'}</td><td className="sml">{device(l.user_agent)}</td></tr>)}
    </tbody></table></div></div>
  </>);
}
