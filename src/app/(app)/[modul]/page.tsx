import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { MODULES } from '@/lib/modules';

export default async function Placeholder({ params }: { params: Promise<{ modul: string }> }) {
  const { modul } = await params;
  const m = MODULES.find(x => x.slug === modul && x.stage);
  if (!m) notFound();
  await requireUser(m.perm);
  return (<>
    <div className="ph"><div><h1>{m.label}</h1><p>{m.desc}</p></div></div>
    <div className="card"><span className="pill w">Aşama {m.stage}’te eklenecek</span>
      <p className="muted" style={{ marginBottom: 0 }}>Bu ekranın görünümünü Aşama 1 prototipinde onayladınız. Çalışan hali sırası geldiğinde burada olacak.</p></div>
  </>);
}
