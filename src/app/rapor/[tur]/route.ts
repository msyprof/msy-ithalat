// Excel'de açılan CSV raporları (UTF-8 BOM + noktalı virgül).
import { getSession } from '@/lib/auth';
import { can } from '@/lib/roles';
import { sql } from '@/lib/db';
import { audit } from '@/lib/audit';
import { STATUS, landedCost, num } from '@/lib/domain';

const cell = (v: unknown) => { let s = v == null ? '' : typeof v === 'number' ? String(v).replace('.', ',') : String(v); if (/^[=+\-@]/.test(s)) s = "'" + s; return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csv = (head: string[], rows: unknown[][]) => '﻿' + [head, ...rows].map(r => r.map(cell).join(';')).join('\r\n');

export async function GET(req: Request, { params }: { params: Promise<{ tur: string }> }) {
  const { user } = await getSession();
  if (!user) return Response.redirect(new URL('/giris', req.url), 303);
  const { tur } = await params;
  let body = '';
  if (tur === 'dosyalar' && can(user.role, 'dosya')) {
    const r = await sql`select f.*, s.short_name, coalesce((select sum(qty*unit_price) from import_items where file_id=f.id),0)::float as total from import_files f join suppliers s on s.id=f.supplier_id order by f.file_no`;
    body = csv(['Dosya no', 'Konu', 'Tedarikçi', 'Durum', 'Proforma no', 'Proforma tarihi', 'Konteyner', 'Konteyner no', 'Yükleme', 'Varış limanı', 'ETD', 'ETA', 'Tutar USD', 'Beyanname'],
      r.map(f => [f.file_no, f.title, f.short_name, STATUS[f.status], f.pi_no, f.pi_date, f.container_type, f.container_no, f.pol, f.pod, f.etd, f.eta, num(f.total), f.customs_decl_no]));
  } else if (tur === 'odemeler' && can(user.role, 'odeme')) {
    const r = await sql`select p.*, f.file_no, s.short_name from payments p join import_files f on f.id=p.file_id join suppliers s on s.id=f.supplier_id order by f.file_no, p.kind`;
    body = csv(['Dosya no', 'Tedarikçi', 'Tür', 'Tutar', 'Para birimi', 'Vade', 'Ödeme tarihi', 'Banka ref.', 'Açıklama'], r.map(p => [p.file_no, p.short_name, p.kind, num(p.amount), p.currency, p.due_date, p.paid_at, p.bank_ref, p.notes]));
  } else if (tur === 'maliyet' && can(user.role, 'maliyet')) {
    const files = await sql`select f.id, f.file_no, s.short_name, c.* from import_files f join suppliers s on s.id=f.supplier_id left join import_costs c on c.file_id=f.id order by f.file_no`;
    const items = await sql`select * from import_items`;
    const rows: unknown[][] = [];
    for (const f of files) {
      const it = items.filter(i => i.file_id === f.id).map(i => ({ model: i.model, qty: num(i.qty), unit_price: num(i.unit_price), unit_weight_kg: num(i.unit_weight_kg) }));
      const r = landedCost(it, { freight_usd: num(f.freight_usd), insurance_usd: num(f.insurance_usd), bank_usd: num(f.bank_usd), fx_rate: num(f.fx_rate), duty_try: num(f.duty_try), broker_try: num(f.broker_try), transport_try: num(f.transport_try), other_try: num(f.other_try), alloc_method: f.alloc_method ?? 'deger' });
      for (const x of r.rows) rows.push([f.file_no, f.short_name, x.model, x.qty, +x.unit_price.toFixed(4), +x.share.toFixed(4), +x.unit.toFixed(4), num(f.fx_rate) ? +x.unitTry.toFixed(2) : '', f.is_final ? 'Kesin' : 'Tahmini']);
    }
    body = csv(['Dosya no', 'Tedarikçi', 'Model', 'Adet', 'FOB birim USD', 'Masraf payı USD', 'Geliş maliyeti USD', 'Geliş maliyeti TL', 'Durum'], rows);
  } else return new Response('Bulunamadı veya yetkiniz yok', { status: 404 });
  await audit('rapor_indirildi', { userId: user.id, email: user.email, detail: { rapor: tur } });
  return new Response(body, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="msy-${tur}.csv"`, 'Cache-Control': 'no-store' } });
}
