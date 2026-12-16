import { requireUser, POLICY } from '@/lib/auth';
import { can, ROLE_LABELS } from '@/lib/roles';
import { MODULES } from '@/lib/modules';
import SideNav from '@/components/SideNav';
import { IdleGuard } from '@/components/forms';
import BackButton from '@/components/BackButton';
import { logoutAction } from '@/app/actions';
import { aiProvider } from '@/lib/ai';

export const dynamic = 'force-dynamic';

export const maxDuration = 60; // GTİP kontrolü gibi yapay zekâ işlemleri için
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireUser();
  const mods = MODULES.filter(m => can(me.role, m.perm));
  const initials = me.fullName.split(/\s+/).map(s => s[0]).slice(0, 2).join('').toLocaleUpperCase('tr');
  return (<div className="app">
    <aside className="side"><div className="side-logo"><img src="/msy-logo.png" alt="MSY Professional" width={900} height={271} /><span>İthalat Yönetimi</span></div><SideNav mods={mods} /></aside>
    <main>
      <div className="top">
        <BackButton />
        {aiProvider() === 'mock' ? <span className="pill w hide-m">Test modu · yapay zekâ yalnızca örnek belgeleri okur</span> : <span />}
        <div className="usr"><span className="nm">{me.fullName} · {ROLE_LABELS[me.role]}</span><span className="av">{initials}</span>
          <form action={logoutAction}><button className="btn sm" aria-label="Güvenli çıkış"><span className="hide-m">Güvenli </span>Çıkış</button></form></div>
      </div>
      <div className="view">{children}</div>
    </main>
    {!me.remember && <IdleGuard minutes={POLICY.idleMin} logout={logoutAction} />}
  </div>);
}
