import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { PageHead } from '@/components/ui';
import ProductForm from '../ProductForm';
export default async function Page() {
  await requireUser('urun');
  const sup = await sql<{ id: string; short_name: string }[]>`select id, short_name from suppliers order by short_name`;
  return (<><PageHead title="Yeni ürün" /><div className="card"><ProductForm suppliers={sup} /></div></>);
}
