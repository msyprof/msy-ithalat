import AuthShell from '@/components/AuthShell';
import { ResetForm } from '@/components/forms';
import { resetValid } from '@/lib/auth';

export default async function Page({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const t = String((await searchParams).t ?? '').slice(0, 100);
  const ok = await resetValid(t);
  return (<AuthShell>
    <h2>Yeni şifre belirleyin</h2>
    {ok ? (<><p className="s">Yeni şifrenizi kaydettiğinizde açık tüm oturumlar kapatılır.</p><ResetForm token={t} /></>)
      : (<><div className="msg e">Bu bağlantının süresi dolmuş veya daha önce kullanılmış.</div><a className="lnk" href="/sifremi-unuttum">Yeni bağlantı iste</a></>)}
  </AuthShell>);
}
