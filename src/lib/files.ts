import 'server-only';
import { sql } from './db';
import { itemsTotal, num, paymentPlan, missingFor } from './domain';
import { analyze } from './analysis';

export type FileRow = Record<string, any>;

export async function nextFileNo(year = new Date().getFullYear()) {
  const [r] = await sql`select coalesce(max(substring(file_no from '\\d{3,}$')::int), 0) + 1 as n from import_files where file_no like ${'IMP-' + year + '-%'}`;
  return `IMP-${year}-${String(r.n).padStart(3, '0')}`;
}

export async function loadFile(no: string) {
  if (!/^IMP-\d{4}-\d{3,}$/.test(no)) return null;
  const [f] = await sql`select f.*, s.short_name, s.name as supplier_name from import_files f join suppliers s on s.id = f.supplier_id where f.file_no = ${no}`;
  if (!f) return null;
  // Sorgular sırayla çalışır: sunucusuz ortamda tek bağlantı yeterli ve daha güvenilir.
  const items = await sql`select * from import_items where file_id = ${f.id} order by sort, model`;
  const docs = await sql`select id, doc_type, original_name, mime, size_bytes, sha256, uploaded_at, ai_status, ai_data, ai_confidence, ai_error, source, deleted_at from documents where file_id = ${f.id} order by uploaded_at`;
  const payments = await sql`select * from payments where file_id = ${f.id} order by case kind when 'kapora' then 0 when 'bakiye' then 1 else 2 end, due_date nulls last`;
  const costRows = await sql`select * from import_costs where file_id = ${f.id}`;
  const decisions = await sql`select * from check_decisions where file_id = ${f.id}`;
  const live = docs.filter(d => !d.deleted_at);
  const have = new Set(live.map(d => d.doc_type as string));
  return { f, items, docs: live, trash: docs.filter(d => d.deleted_at), payments, cost: costRows[0] ?? null, decisions, have, total: itemsTotal(items as never), missing: missingFor(f.status, have) };
}

/** Ödenmemiş kapora/bakiye tutarlarını ve vadelerini güncel toplam ve tarihlere göre yeniler. */
export async function syncPlan(fileId: string) {
  const [f] = await sql`select deposit_pct, pi_date, etd, is_historic from import_files where id = ${fileId}`;
  if (f.is_historic) return;
  const items = await sql`select qty, unit_price from import_items where file_id = ${fileId}`;
  const total = itemsTotal(items as never);
  const plan = paymentPlan(total, num(f.deposit_pct), f.pi_date, f.etd);
  const pays = await sql`select * from payments where file_id = ${fileId} and kind in ('kapora','bakiye')`;
  const k = pays.find(p => p.kind === 'kapora'), b = pays.find(p => p.kind === 'bakiye');
  if (!k) await sql`insert into payments (file_id, kind, amount, due_date) values (${fileId}, 'kapora', ${plan[0].amount}, ${plan[0].due})`;
  else if (!k.paid_at) await sql`update payments set amount = ${plan[0].amount}, due_date = coalesce(${plan[0].due}, due_date) where id = ${k.id}`;
  const depAmount = k?.paid_at ? num(k.amount) : plan[0].amount;
  const bal = Math.round((total - depAmount) * 100) / 100;
  if (!b) await sql`insert into payments (file_id, kind, amount, due_date) values (${fileId}, 'bakiye', ${Math.max(0, bal)}, ${plan[1].due})`;
  else if (!b.paid_at) await sql`update payments set amount = ${Math.max(0, bal)}, due_date = coalesce(${plan[1].due}, due_date) where id = ${b.id}`;
}

/** Tüm dosyaları kontrolleriyle birlikte yükler (panel, kontrol ve uygunluk ekranları için). Yılda ~10 dosya için yeterince hızlı. */
export async function loadAll() {
  const files = await sql`select f.*, s.short_name, s.name as supplier_name from import_files f join suppliers s on s.id = f.supplier_id order by f.file_no desc`;
  const items = await sql`select * from import_items order by sort`;
  const docs = await sql`select id, file_id, doc_type, original_name, uploaded_at, ai_status, ai_data, deleted_at from documents where deleted_at is null`;
  const pays = await sql`select * from payments`;
  const decs = await sql`select * from check_decisions`;
  return files.map(f => {
    const it = items.filter(i => i.file_id === f.id), dc = docs.filter(d => d.file_id === f.id), py = pays.filter(p => p.file_id === f.id);
    const have = new Set(dc.map(d => d.doc_type as string));
    return { f, items: it, docs: dc, payments: py, total: itemsTotal(it as never), missing: missingFor(f.status, have), A: analyze(f, it, dc, py, decs.filter(d => d.file_id === f.id)) };
  });
}
