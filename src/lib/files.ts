import 'server-only';
import { sql } from './db';
import { itemsTotal, num, paymentPlan, missingFor } from './domain';
import { prodDirMap } from './doccompare';
import { haveTypes } from './models';
import { analyze } from './analysis';
import { setRegs } from './doc-rules';

/** Yürürlükteki yönetmelik listesini kurallara aktarır (en çok 30 saniyede bir okunur). */
let regAt = 0;
export async function refreshRegs(force = false) {
  if (!force && Date.now() - regAt < 30_000) return; regAt = Date.now();
  try { setRegs(await sql`select konu, no, name, effective::text, ends::text from mevzuat where no is not null` as never); } catch { /* tablo henüz yoksa yerleşik liste kullanılır */ }
}

export type FileRow = Record<string, any>;

export async function nextFileNo(year = new Date().getFullYear()) {
  const [r] = await sql`select coalesce(max(substring(file_no from '\\d{3,}$')::int), 0) + 1 as n from import_files where file_no like ${'IMP-' + year + '-%'}`;
  return `IMP-${year}-${String(r.n).padStart(3, '0')}`;
}

export async function loadFile(no: string) {
  if (!/^IMP-\d{4}-\d{3,}$/.test(no)) return null;
  await refreshRegs();
  // Tek veritabanı gidiş-dönüşü: sunucu ile veritabanı farklı bölgelerdeyken hız için önemli.
  const [r] = await sql`
    with f as (select f.*, s.short_name, s.name as supplier_name from import_files f join suppliers s on s.id = f.supplier_id where f.file_no = ${no})
    select (select row_to_json(f) from f) as f,
      (select coalesce(json_agg(to_jsonb(i) || jsonb_build_object('prod_kg', p.unit_weight_kg) order by i.sort, i.model), '[]') from import_items i left join products p on upper(p.model) = upper(i.model) where i.file_id = (select id from f)) as items,
      (select coalesce(json_agg(d order by d.uploaded_at), '[]') from (select id, doc_type, original_name, mime, size_bytes, sha256, uploaded_at, ai_read_at, ai_status, ai_data, ai_confidence, ai_error, source, source_path, deleted_at, approved_at, item_models, label_kind from documents where file_id = (select id from f)) d) as docs,
      (select coalesce(json_agg(a), '[]') from (select d.id, d.original_name, d.ai_data, d.approved_at, f2.file_no from documents d join import_files f2 on f2.id = d.file_id
        where f2.supplier_id = (select supplier_id from f) and d.doc_type = 'UB' and d.approved_at is not null and d.deleted_at is null and d.ai_data is not null order by d.approved_at desc limit 60) a) as approved_ce,
      (select coalesce(json_agg(p), '[]') from (select model, required_directives from products where cardinality(required_directives) > 0) p) as prod_dirs,
      (select coalesce(json_agg(p order by case p.kind when 'kapora' then 0 when 'bakiye' then 1 else 2 end, p.due_date nulls last), '[]') from payments p where p.file_id = (select id from f)) as payments,
      (select row_to_json(c) from import_costs c where c.file_id = (select id from f)) as cost,
      (select coalesce(json_agg(c), '[]') from check_decisions c where c.file_id = (select id from f)) as decisions`;
  const f = r?.f as FileRow | null;
  if (!f) return null;
  const items = r.items as FileRow[], docs = r.docs as FileRow[], payments = r.payments as FileRow[], decisions = r.decisions as FileRow[], approvedCe = r.approved_ce as FileRow[], prodDirs = prodDirMap(r.prod_dirs as never);
  const live = docs.filter(d => !d.deleted_at);
  const have = haveTypes(f, items, live);   // CE, uygunluk beyanı ve etiketler kalem bazında
  return { f, items, docs: live, trash: docs.filter(d => d.deleted_at), payments, cost: (r.cost as FileRow | null) ?? null, decisions, approvedCe, prodDirs, have, total: itemsTotal(items as never), missing: missingFor(f.status, have) };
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
  await refreshRegs();
  const [r] = await sql`
    select
      (select coalesce(json_agg(x order by x.file_no desc), '[]') from (select f.*, s.short_name, s.name as supplier_name from import_files f join suppliers s on s.id = f.supplier_id) x) as files,
      (select coalesce(json_agg(i order by i.sort), '[]') from import_items i) as items,
      (select coalesce(json_agg(d), '[]') from (select id, file_id, doc_type, original_name, uploaded_at, ai_status, ai_data, source, approved_at, deleted_at, item_models, label_kind from documents where deleted_at is null) d) as docs,
      (select coalesce(json_agg(p), '[]') from payments p) as pays,
      (select coalesce(json_agg(c), '[]') from check_decisions c) as decs,
      (select coalesce(json_agg(a), '[]') from (select d.id, d.original_name, d.ai_data, d.approved_at, f2.file_no, f2.supplier_id from documents d join import_files f2 on f2.id = d.file_id where d.doc_type = 'UB' and d.approved_at is not null and d.deleted_at is null and d.ai_data is not null order by d.approved_at desc) a) as approved,
      (select coalesce(json_agg(p), '[]') from (select model, required_directives from products where cardinality(required_directives) > 0) p) as prod_dirs`;
  const files = r.files as FileRow[], items = r.items as FileRow[], docs = r.docs as FileRow[], pays = r.pays as FileRow[], decs = r.decs as FileRow[], approved = r.approved as FileRow[], prodDirs = prodDirMap(r.prod_dirs as never);
  return files.map(f => {
    const it = items.filter(i => i.file_id === f.id), dc = docs.filter(d => d.file_id === f.id), py = pays.filter(p => p.file_id === f.id);
    const have = haveTypes(f, it, dc);
    return { f, items: it, docs: dc, payments: py, total: itemsTotal(it as never), missing: missingFor(f.status, have), A: analyze(f, it, dc, py, decs.filter(d => d.file_id === f.id), approved.filter(a => a.supplier_id === f.supplier_id), prodDirs) };
  });
}
