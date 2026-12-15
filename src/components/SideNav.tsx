'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Mod } from '@/lib/modules';

export default function SideNav({ mods }: { mods: Mod[] }) {
  const path = usePathname();
  let grp = '';
  return (<nav>{mods.map(m => {
    const href = '/' + m.slug, on = path === href;
    const head = m.grp !== grp ? (grp = m.grp, <div className="grp" key={'g' + m.grp}>{m.grp}</div>) : null;
    return [head, <Link key={m.slug || 'panel'} href={href} className={(on ? 'on ' : '') + (m.stage ? 'soon' : '')} aria-current={on ? 'page' : undefined}>
      {m.label}{m.stage ? <small>Aşama {m.stage}</small> : null}</Link>];
  })}</nav>);
}
