import AuthShell from '@/components/AuthShell';
import { SetupForm } from '@/components/forms';
import { sql } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const [{ n }] = await sql`select count(*)::int as n from users`;
  return (<AuthShell>
    <h2>İlk kurulum</h2>
    {n > 0 ? (<><div className="msg i">Kurulum tamamlanmış. Bu sayfa artık kullanılamaz.</div><a className="lnk" href="/giris">Girişe git</a></>)
      : (<><p className="s">Sistemin tek yönetici hesabını oluşturun. Bu sayfa yalnızca bir kez çalışır ve kurulum anahtarı gerektirir.</p><SetupForm /></>)}
  </AuthShell>);
}
