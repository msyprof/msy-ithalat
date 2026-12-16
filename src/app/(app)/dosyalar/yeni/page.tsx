import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { PageHead } from '@/components/ui';
import ActionForm from '@/components/ActionForm';
import ShipmentFields from '../ShipmentFields';
import ItemsEditor from '../ItemsEditor';
import { createFile } from '../actions';

export default async function Page() {
  await requireUser('dosya');
  const sups = await sql<{ id: string; short_name: string }[]>`select id, short_name from suppliers where is_active order by short_name`;
  const prods = await sql<{ model: string; description: string; gtip: string | null; unit_weight_kg: string | null; brand: string | null; specs: string | null; gtip_ok: boolean }[]>`select model, description, gtip, unit_weight_kg::text, brand, specs, (gtip_approved_at is not null) as gtip_ok from products order by model`;
  if (!sups.length) return (<><PageHead title="Yeni ithalat dosyası" /><div className="card">Önce bir tedarikçi ekleyin. <Link className="btn p" href="/tedarikciler/yeni">Tedarikçi ekle</Link></div></>);
  return (<>
    <PageHead title="Yeni ithalat dosyası" sub="Dosya numarası otomatik verilir. Kaydettiğinizde %30 kapora ve yükleme öncesi bakiye ödemeleri planlanır." />
    <ActionForm action={createFile} submit="Dosyayı oluştur">
      <div className="card" style={{ marginBottom: 16 }}><h2>Sipariş ve sevkiyat</h2><ShipmentFields sups={sups} withSupplier /></div>
      <div className="card"><h2>Ürün kalemleri</h2><p className="sml muted" style={{ marginTop: -6 }}>Proformadaki kalemleri girin. Proforma PDF’i yüklendiğinde yapay zekâ ile okunup karşılaştırılacak; kalemleri sonra da düzenleyebilirsiniz.</p><ItemsEditor products={prods} /></div>
    </ActionForm>
  </>);
}
