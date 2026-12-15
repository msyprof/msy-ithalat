import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { PageHead, Empty, StatusPill } from '@/components/ui';
import { landedCost, fmtUsd, fmtNum, num } from '@/lib/domain';

export default async function Page() {
  await requireUser('maliyet');
  const files = await sql`select f.id, f.file_no, f.title, f.status, s.short_name, c.* from import_files f join suppliers s on s.id = f.supplier_id left join import_costs c on c.file_id = f.id order by f.file_no desc`;
  const items = await sql`select file_id, model, qty, unit_price, unit_weight_kg from import_items`;
  const rows = files.map(f => {
    const it = items.filter(i => i.file_id === f.id).map(i => ({ model: i.model, qty: num(i.qty), unit_price: num(i.unit_price), unit_weight_kg: num(i.unit_weight_kg) }));
    const r = landedCost(it, { freight_usd: num(f.freight_usd), insurance_usd: num(f.insurance_usd), bank_usd: num(f.bank_usd), fx_rate: num(f.fx_rate), duty_try: num(f.duty_try), broker_try: num(f.broker_try), transport_try: num(f.transport_try), other_try: num(f.other_try), alloc_method: f.alloc_method ?? 'deger' });
    return { f, r };
  });
  return (<>
    <PageHead title="Maliyet ve raporlar" sub="Ürün başına gerçek geliş maliyeti. Ayrıntı ve düzenleme her dosyanın Maliyet sekmesinde.">
      <a className="btn" href="/rapor/maliyet">Maliyet (CSV)</a><a className="btn" href="/rapor/dosyalar">Dosyalar (CSV)</a><a className="btn" href="/rapor/odemeler">Ödemeler (CSV)</a></PageHead>
    <div className="card">{!rows.length ? <Empty>Dosya yok.</Empty> : <div className="scroll"><table className="t"><thead><tr><th>Dosya</th><th>Tedarikçi</th><th>Durum</th><th className="n">Mal bedeli</th><th className="n">Ek masraf</th><th className="n">Toplam geliş</th><th className="n">Etki</th><th>Hesap</th></tr></thead><tbody>
      {rows.map(({ f, r }) => <tr key={f.file_no}><td><Link className="rowlink" href={`/dosyalar/${f.file_no}?sekme=maliyet`}>{f.file_no}</Link><div className="sml muted">{f.title}</div></td><td>{f.short_name}</td><td><StatusPill s={f.status} /></td>
        <td className="n">{fmtUsd(r.fob)}</td><td className="n">{fmtUsd(r.extra)}</td><td className="n"><b>{fmtUsd(r.total)}</b></td><td className="n">+%{fmtNum(r.pct, 1)}</td><td>{r.missingFx ? <span className="pill r">Kur eksik</span> : f.is_final ? <span className="pill ok">Kesin</span> : <span className="pill w">Tahmini</span>}</td></tr>)}
    </tbody></table></div>}</div>
    <p className="note">CSV dosyaları Excel’de doğrudan açılır (Türkçe karakter ve noktalı virgül ayracıyla). Tek dosyanın yazdırılabilir raporu için dosyanın Maliyet sekmesindeki bağlantıyı kullanın; tarayıcıdan “PDF olarak kaydet” diyebilirsiniz.</p>
  </>);
}
