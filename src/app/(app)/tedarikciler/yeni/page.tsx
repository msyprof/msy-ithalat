import { requireUser } from '@/lib/auth';
import { PageHead } from '@/components/ui';
import SupplierForm from '../SupplierForm';
export default async function Page() {
  await requireUser('tedarikci');
  return (<><PageHead title="Yeni tedarikçi" /><div className="card"><SupplierForm /></div></>);
}
