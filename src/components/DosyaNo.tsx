import { belgeNolari } from '@/lib/belge-no';
/** Dosyanın fatura/PL/proforma numarası. `alt` verilirse IMP numarası altında küçük yazar. */
export default async function DosyaNo({ no, alt }: { no: string; alt?: boolean }) {
  const n = (await belgeNolari()).get(no); if (!n) return <>{no}</>;
  return alt ? <>{n}<span className="sml muted" style={{ display: 'block', fontWeight: 400 }}>{no}</span></> : <>{n}</>;
}
