import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { ROLE_LABELS, ROLE_PERMS, type Role } from '@/lib/roles';

const PERM_LABELS: Record<string, string> = { panel: 'Panel', dosya: 'İthalat dosyaları', belge: 'Belgeler', tedarikci: 'Tedarikçiler', urun: 'Ürünler', gumruk: 'Gümrük', odeme: 'Ödemeler', maliyet: 'Maliyet', aktarim: 'Aktarım', guvenlik: 'Kendi güvenlik ayarları', kullanici: 'Kullanıcı yönetimi' };

export default async function Page() {
  await requireUser('kullanici');
  const users = await sql`select full_name, email, role, is_active, last_login_at from users order by created_at`;
  const fmt = (d: Date | null) => d ? new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Istanbul' }).format(d) : '—';
  return (<>
    <div className="ph"><div><h1>Kullanıcılar ve roller</h1><p>Şimdilik tek kullanıcı var. Yeni kullanıcı ekleme, ihtiyaç olduğunda açılacak; altyapı hazır.</p></div></div>
    <div className="card" style={{ marginBottom: 16 }}><div className="scroll"><table className="t"><thead><tr><th>Ad soyad</th><th>E-posta</th><th>Rol</th><th>Durum</th><th>Son giriş</th></tr></thead><tbody>
      {users.map(u => <tr key={u.email}><td><b>{u.full_name}</b></td><td>{u.email}</td><td>{ROLE_LABELS[u.role as Role]}</td><td>{u.is_active ? <span className="pill ok">Aktif</span> : <span className="pill n">Pasif</span>}</td><td className="sml">{fmt(u.last_login_at)}</td></tr>)}
    </tbody></table></div></div>
    <div className="card"><h2>Rol yetkileri</h2><div className="scroll"><table className="t"><thead><tr><th>Rol</th><th>Erişebildiği alanlar</th></tr></thead><tbody>
      {(Object.keys(ROLE_LABELS) as Role[]).map(r => <tr key={r}><td><b>{ROLE_LABELS[r]}</b></td><td className="sml">{ROLE_PERMS[r] === '*' ? 'Her şey' : (ROLE_PERMS[r] as string[]).map(p => PERM_LABELS[p]).join(', ')}</td></tr>)}
    </tbody></table></div></div>
  </>);
}
