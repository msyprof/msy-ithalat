import { requireUser, POLICY } from '@/lib/auth';
import { sql } from '@/lib/db';
import { MODULES } from '@/lib/modules';
import { can } from '@/lib/roles';

export default async function Panel() {
  const me = await requireUser('panel');
  const [u] = await sql`select last_login_at from users where id = ${me.id}`;
  const [prev] = await sql`select at, ip from audit_log where user_id = ${me.id} and action = 'giris' order by at desc offset 1 limit 1`;
  const [f] = await sql`select count(*)::int as n from audit_log where user_id = ${me.id} and action in ('giris_basarisiz','kod_hatali') and at > now() - interval '7 days'`;
  const fmt = (d: Date) => new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' }).format(d);
  const soon = MODULES.filter(m => m.stage && can(me.role, m.perm));
  return (<>
    <div className="ph"><div><h1>Hoş geldiniz, {me.fullName.split(' ')[0]}</h1><p>Aşama 2: güvenli altyapı. İş modülleri sonraki aşamalarda bu ekrana eklenecek.</p></div></div>
    <div className="g3" style={{ marginBottom: 16 }}>
      <div className="kpi"><span>Bu giriş</span><b>{u?.last_login_at ? fmt(u.last_login_at) : '—'}</b><small>e-posta kodu ile doğrulandı</small></div>
      <div className="kpi"><span>Önceki giriş</span><b>{prev ? fmt(prev.at) : 'İlk giriş'}</b><small>{prev ? `IP: ${prev.ip}` : ''}</small></div>
      <div className={'kpi' + (f.n ? ' r' : '')}><span>Son 7 günde hatalı deneme</span><b>{f.n}</b><small>{f.n ? 'Ayrıntı: Güvenlik ekranı' : 'Sorun yok'}</small></div>
    </div>
    <div className="g2">
      <div className="card"><h2>Bu aşamada çalışan güvenlik önlemleri</h2><ul className="chk">
        {[`Şifre + e-postaya gelen 6 haneli kod (${POLICY.codeMin} dk geçerli, tek kullanımlık)`,
          `${POLICY.maxFail} hatalı denemede ${POLICY.lockMin} dakika kilit + e-posta uyarısı`,
          `${POLICY.idleMin} dakika işlemsizlikte otomatik çıkış; en uzun oturum ${POLICY.absHours} saat`,
          'Şifreler geri çevrilemez biçimde (bcrypt) saklanır',
          'Rol ve yetki altyapısı (şimdilik tek kullanıcı: Yönetici)',
          'Değiştirilemez işlem kaydı (kim, ne zaman, hangi IP)',
          'Tarayıcı güvenlik başlıkları, arama motorlarına kapalı'].map(t => <li key={t}><em>✓</em>{t}</li>)}
      </ul></div>
      <div className="card"><h2>Sıradaki modüller</h2><div className="scroll"><table className="t"><tbody>
        {soon.map(m => <tr key={m.slug}><td><b>{m.label}</b><div className="sml muted">{m.desc}</div></td><td><span className="pill n">Aşama {m.stage}</span></td></tr>)}
      </tbody></table></div></div>
    </div>
  </>);
}
