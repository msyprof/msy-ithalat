import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { PageHead } from '@/components/ui';
import NewFileForm from './NewFileForm';

export default async function Page() {
  await requireUser('dosya');
  const sups = await sql<{ id: string; short_name: string; name: string }[]>`select id, short_name, name from suppliers where is_active order by short_name`;
  const prods = await sql<{ model: string; description: string; gtip: string | null; unit_weight_kg: string | null; brand: string | null; specs: string | null; gtip_ok: boolean }[]>`select model, description, gtip, unit_weight_kg::text, brand, specs, (gtip_approved_at is not null) as gtip_ok from products order by model`;
  if (!sups.length) return (<><PageHead title="Yeni ithalat dosyası" /><div className="card">Önce bir tedarikçi ekleyin. <Link className="btn p" href="/tedarikciler/yeni">Tedarikçi ekle</Link></div></>);
  return (<>
    <PageHead title="Yeni ithalat dosyası" sub="Dosya numarası otomatik verilir. Kaydettiğinizde %30 kapora ve yükleme öncesi bakiye ödemeleri planlanır." />
    <NewFileForm sups={sups.map(x => ({ ...x }))} prods={prods.map(x => ({ ...x }))} />
  </>);
}
