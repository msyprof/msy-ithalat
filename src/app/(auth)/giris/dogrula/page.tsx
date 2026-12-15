import { redirect } from 'next/navigation';
import AuthShell from '@/components/AuthShell';
import { CodeForm } from '@/components/forms';
import { pendingEmail, POLICY } from '@/lib/auth';

export default async function Page() {
  const masked = await pendingEmail();
  if (!masked) redirect('/giris');
  return (<AuthShell>
    <h2>E-posta doğrulaması</h2>
    <p className="s">2. adım: <b style={{ color: '#fff' }}>{masked}</b> adresine 6 haneli bir kod gönderdik. Kod {POLICY.codeMin} dakika geçerlidir.</p>
    <CodeForm />
    <a className="lnk" href="/giris">← Farklı hesapla giriş</a>
  </AuthShell>);
}
