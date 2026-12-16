'use client';
import { useActionState, useEffect, useRef, useState, startTransition } from 'react';
import { loginAction, codeAction, resendAction, forgotAction, resetAction, setupAction, changePasswordAction } from '@/app/actions';
import type { FormState } from '@/lib/auth';

function Submit({ children, pending, className = 'lbtn' }: { children: React.ReactNode; pending: boolean; className?: string }) {
  return <button className={className} disabled={pending}>{pending ? 'Lütfen bekleyin…' : children}</button>;
}
// Form gönderildiğinde alanların silinmemesi için (hata olursa kullanıcı yeniden yazmak zorunda kalmasın)
const keep = (act: (fd: FormData) => void) => (e: React.FormEvent<HTMLFormElement>) => {
  e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => act(fd));
};
function Msg({ s, dark = true }: { s: FormState; dark?: boolean }) {
  if (!s) return null;
  const cls = dark ? 'msg' : 'amsg';
  return <>{s.error && <div className={`${cls} e`} role="alert">{s.error}</div>}{s.ok && <div className={`${cls} o`} role="status">{s.ok}</div>}</>;
}

export function LoginForm() {
  const [s, act, pending] = useActionState(loginAction, undefined);
  return (<form onSubmit={keep(act)}>
    <label htmlFor="email">E-posta</label><input id="email" name="email" type="email" autoComplete="username" required autoFocus />
    <label htmlFor="password">Şifre</label><input id="password" name="password" type="password" autoComplete="current-password" required />
    <Msg s={s} /><Submit pending={pending}>Devam et</Submit>
  </form>);
}

export function CodeForm() {
  const [s, act, pending] = useActionState(codeAction, undefined);
  const [r, resend, rPending] = useActionState(resendAction, undefined);
  const restart = s?.restart || r?.restart;
  return (<>
    <form onSubmit={keep(act)}>
      <label htmlFor="code">Doğrulama kodu</label>
      <input id="code" name="code" className="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} pattern="[0-9 ]{6,7}" required autoFocus />
      <label className="remember"><input type="checkbox" name="remember" value="1" defaultChecked /> Bu cihazda oturumum açık kalsın<small>Siz “Güvenli çıkış” yapana kadar açık kalır (en çok 90 gün). Ortak kullanılan bilgisayarlarda işareti kaldırın.</small></label>
      <Msg s={s} />{!s?.error && <Msg s={r} />}
      {restart ? <a className="lbtn" style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }} href="/giris">Yeniden giriş yap</a> : <Submit pending={pending}>Doğrula ve gir</Submit>}
    </form>
    {!restart && <form onSubmit={keep(() => resend())}><Submit pending={rPending} className="lbtn ghost">Yeni kod gönder</Submit></form>}
  </>);
}

export function ForgotForm() {
  const [s, act, pending] = useActionState(forgotAction, undefined);
  return (<form onSubmit={keep(act)}>
    <label htmlFor="email">E-posta</label><input id="email" name="email" type="email" autoComplete="username" required autoFocus />
    <Msg s={s} />{!s?.ok && <Submit pending={pending}>Sıfırlama bağlantısı gönder</Submit>}
  </form>);
}

const PW_HINT = 'En az 12 karakter; en az bir harf ve bir rakam.';
export function ResetForm({ token }: { token: string }) {
  const [s, act, pending] = useActionState(resetAction, undefined);
  return (<form onSubmit={keep(act)}>
    <input type="hidden" name="t" value={token} />
    <label htmlFor="password">Yeni şifre</label><input id="password" name="password" type="password" autoComplete="new-password" required minLength={12} autoFocus />
    <div className="hint">{PW_HINT}</div>
    <label htmlFor="password2">Yeni şifre (tekrar)</label><input id="password2" name="password2" type="password" autoComplete="new-password" required minLength={12} />
    <Msg s={s} /><Submit pending={pending}>Şifreyi kaydet</Submit>
  </form>);
}

export function SetupForm() {
  const [s, act, pending] = useActionState(setupAction, undefined);
  return (<form onSubmit={keep(act)}>
    <label htmlFor="token">Kurulum anahtarı</label><input id="token" name="token" type="password" required autoComplete="off" />
    <label htmlFor="name">Ad soyad</label><input id="name" name="name" required autoComplete="name" />
    <label htmlFor="email">E-posta (kodlar buraya gelecek)</label><input id="email" name="email" type="email" required autoComplete="username" />
    <label htmlFor="password">Şifre</label><input id="password" name="password" type="password" required minLength={12} autoComplete="new-password" />
    <div className="hint">{PW_HINT}</div>
    <label htmlFor="password2">Şifre (tekrar)</label><input id="password2" name="password2" type="password" required minLength={12} autoComplete="new-password" />
    <Msg s={s} /><Submit pending={pending}>Yönetici hesabını oluştur</Submit>
  </form>);
}

export function ChangePasswordForm() {
  const [s, act, pending] = useActionState(changePasswordAction, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (s?.ok) ref.current?.reset(); }, [s]);
  return (<form onSubmit={keep(act)} className="frm" ref={ref}>
    <label htmlFor="current">Mevcut şifre</label><input id="current" name="current" type="password" required autoComplete="current-password" />
    <label htmlFor="password">Yeni şifre</label><input id="password" name="password" type="password" required minLength={12} autoComplete="new-password" />
    <div className="sml muted" style={{ marginTop: 4 }}>{PW_HINT}</div>
    <label htmlFor="password2">Yeni şifre (tekrar)</label><input id="password2" name="password2" type="password" required minLength={12} autoComplete="new-password" />
    <Msg s={s} dark={false} />
    <div style={{ marginTop: 14 }}><Submit pending={pending} className="btn p">Şifreyi değiştir</Submit></div>
  </form>);
}

/* İşlemsizlik koruması: 30 dk hareketsizlikte çıkış, 28. dakikada uyarı. Hareket varken oturumu canlı tutar. */
export function IdleGuard({ minutes, logout }: { minutes: number; logout: (fd: FormData) => Promise<void> }) {
  const [warn, setWarn] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    let last = Date.now(), lastPing = Date.now();
    const onAct = () => {
      last = Date.now(); setWarn(false);
      if (Date.now() - lastPing > 4 * 60_000) { lastPing = Date.now(); fetch('/api/oturum', { method: 'POST' }).then(r => { if (r.status === 401) location.href = '/giris?neden=zaman-asimi'; }).catch(() => {}); }
    };
    const evs = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    evs.forEach(e => window.addEventListener(e, onAct, { passive: true }));
    const t = setInterval(() => {
      const idle = Date.now() - last;
      if (idle > minutes * 60_000) formRef.current?.requestSubmit();
      else setWarn(idle > (minutes - 2) * 60_000);
    }, 10_000);
    return () => { evs.forEach(e => window.removeEventListener(e, onAct)); clearInterval(t); };
  }, [minutes]);
  return (<>
    <form ref={formRef} action={logout} hidden><input type="hidden" name="neden" value="zaman-asimi" /></form>
    {warn && <div className="idle" role="alert">İşlem yapılmadığı için oturumunuz 2 dakika içinde kapanacak. <button className="btn sm p" onClick={() => setWarn(false)}>Devam et</button></div>}
  </>);
}
