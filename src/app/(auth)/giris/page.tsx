import { redirect } from 'next/navigation';
import AuthShell from '@/components/AuthShell';
import { LoginForm } from '@/components/forms';
import { getSession } from '@/lib/auth';

const NOTES: Record<string, [string, string]> = {
  'zaman-asimi': ['i', 'Uzun süre işlem yapılmadığı için oturumunuz güvenlik amacıyla kapatıldı.'],
  cikis: ['o', 'Güvenli çıkış yapıldı.'],
  'sifre-yenilendi': ['o', 'Şifreniz yenilendi. Yeni şifrenizle giriş yapın.'],
  kurulum: ['o', 'Yönetici hesabı oluşturuldu. Şimdi giriş yapabilirsiniz.'],
};

export default async function Page({ searchParams }: { searchParams: Promise<{ neden?: string }> }) {
  const { user } = await getSession();
  if (user) redirect('/');
  const n = NOTES[(await searchParams).neden ?? ''];
  return (<AuthShell>
    <h2>Giriş</h2><p className="s">1. adım: e-posta ve şifreniz. Ardından e-postanıza bir doğrulama kodu gelecek.</p>
    {n && <div className={`msg ${n[0]}`}>{n[1]}</div>}
    <LoginForm />
    <a className="lnk" href="/sifremi-unuttum">Şifremi unuttum</a>
  </AuthShell>);
}
