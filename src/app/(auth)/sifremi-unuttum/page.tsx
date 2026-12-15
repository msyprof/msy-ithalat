import AuthShell from '@/components/AuthShell';
import { ForgotForm } from '@/components/forms';

export default function Page() {
  return (<AuthShell>
    <h2>Şifremi unuttum</h2><p className="s">Kayıtlı e-posta adresinizi yazın; şifre yenileme bağlantısı gönderelim.</p>
    <ForgotForm /><a className="lnk" href="/giris">← Girişe dön</a>
  </AuthShell>);
}
