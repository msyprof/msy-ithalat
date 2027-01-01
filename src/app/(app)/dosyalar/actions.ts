'use server';
import { parseNum } from '@/lib/num';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { sql } from '@/lib/db';
import { ctx, s, sn, sd, opt } from '@/lib/act';
import { registerItems, autoText } from '@/lib/auto-products';
import { nextFileNo, syncPlan, loadFile } from '@/lib/files';
import { STATUS, CUSTOMS, missingFor, num } from '@/lib/domain';
import { belgedenDegerler, DOLDURULUR } from '@/lib/eksik-bilgi';
import { unseal } from '@/lib/upload-token';
import type { Draft } from './proforma';
import type { AState } from '@/components/ActionForm';

type In = { model: string; description: string; qty: string; unit_price: string; gtip: string; unit_weight_kg: string; needs_cert?: boolean };
function parseItems(raw: string): { items?: { model: string; description: string | null; qty: number; unit_price: number; gtip: string | null; unit_weight_kg: number | null; needs_cert: boolean; sort: number }[]; error?: string } {
  let arr: In[];
  try { arr = JSON.parse(raw || '[]'); } catch { return { error: 'Kalemler okunamadı.' }; }
  if (!Array.isArray(arr) || arr.length > 200) return { error: 'Kalem listesi geçersiz.' };
  const n = (v: string, money = false) => { const x = parseNum(v, { money }); return x === null ? NaN : x; };
  const out = [];
  for (const [i, r] of arr.entries()) {
    const qty = n(r.qty, true), price = n(r.unit_price), kg = r.unit_weight_kg ? n(r.unit_weight_kg) : null;
    if (!r.model?.trim()) continue;
    if (!Number.isInteger(qty) || qty <= 0) return { error: `${r.model}: adet pozitif tam sayı olmalı.` };
    if (!(price >= 0)) return { error: `${r.model}: birim fiyat geçersiz.` };
    if (kg !== null && !(kg >= 0)) return { error: `${r.model}: ağırlık geçersiz.` };
    out.push({ model: r.model.trim().toUpperCase().slice(0, 80), description: (r.description || '').trim().slice(0, 300) || null, qty, unit_price: price, gtip: (r.gtip || '').trim().slice(0, 20) || null, unit_weight_kg: kg, needs_cert: r.needs_cert !== false, sort: i });
  }
  return { items: out };
}

/** Kalemleri ürün kaydına alır. Burada sorun çıkarsa dosyanın kaydı etkilenmez. */
async function toProducts(c: Awaited<ReturnType<typeof ctx>>, no: string, supplierId: string, items: Parameters<typeof registerItems>[0]) {
  try { const r = await registerItems(items, supplierId, c.me.id); if (items.length) await c.log('urun_otomatik', { dosya: no, eklenen: r.added, onayli: r.approved, onaylanmayan: r.skipped.map(x => x.model) }); return items.length ? ' ' + autoText(r) : ''; }
  catch (e) { console.error('urun-otomatik', e); return ' Kalemler ürün kaydına alınamadı; yeniden kaydetmeyi deneyin.'; }
}

async function fileIdByNo(no: string) {
  const [f] = await sql`select id, status, file_no, supplier_id from import_files where file_no = ${no}`;
  if (!f) throw new Error('Dosya bulunamadı');
  return f;
}

export async function createFile(_: AState, fd: FormData): Promise<AState> {
  const c = await ctx('dosya');
  const supplier_id = s(fd, 'supplier_id', 40), title = s(fd, 'title', 200);
  if (!/^[0-9a-f-]{36}$/.test(supplier_id)) return { error: 'Tedarikçi seçin.' };
  if (title.length < 2) return { error: 'Konu yazın.' };
  const p = parseItems(s(fd, 'items', 100000));
  if (p.error) return { error: p.error };
  const dep = sn(fd, 'deposit_pct') ?? 30;
  if (!(dep >= 0 && dep <= 100)) return { error: 'Kapora oranı 0-100 arası olmalı.' };
  const pf = s(fd, 'proforma', 500000), dr = pf ? unseal<Draft>('taslak', pf) : null;
  if (pf && (!dr || dr.user !== c.me.id)) return { error: 'Proforma bilgisinin süresi doldu. Proformayı yeniden seçin.' };
  const file_no = await nextFileNo();
  const [f] = await sql`insert into import_files ${sql({
    file_no, supplier_id, title, deposit_pct: dep, container_type: opt(s(fd, 'container_type', 30)), pol: opt(s(fd, 'pol', 60)), pod: opt(s(fd, 'pod', 60)),
    incoterm: opt(s(fd, 'incoterm', 10)), pi_no: opt(s(fd, 'pi_no', 60)), pi_date: sd(fd, 'pi_date'), etd: sd(fd, 'etd'), eta: sd(fd, 'eta'), notes: opt(s(fd, 'notes', 2000)),
  })} returning id`;
  for (const it of p.items!) await sql`insert into import_items ${sql({ ...it, file_id: f.id })}`;
  await sql`insert into import_costs (file_id) values (${f.id})`;
  if (dr) await sql`insert into documents (file_id, doc_type, original_name, mime, size_bytes, sha256, storage_key, uploaded_by, ai_status, ai_data, ai_confidence, ai_model, ai_read_at)
    values (${f.id}, 'PI', ${dr.name}, ${dr.mime}, ${dr.size}, ${dr.sha}, ${dr.key}, ${c.me.id}, 'okundu', ${sql.json(dr.data as never)}, ${typeof dr.data.confidence === 'number' ? Math.max(0, Math.min(1, dr.data.confidence)) : null}, ${dr.model}, now()) on conflict (storage_key) do nothing`;
  await syncPlan(f.id);
  await c.log('dosya_olusturuldu', { dosya: file_no });
  const u = await toProducts(c, file_no, supplier_id, p.items!);
  redirect(`/dosyalar/${file_no}?sekme=belgeler&yeni=${dr ? 2 : 1}&urun=${encodeURIComponent(u.trim().slice(0, 600))}`);
}

export async function updateShipment(_: AState, fd: FormData): Promise<AState> {
  const c = await ctx('dosya');
  const f = await fileIdByNo(s(fd, 'no', 20));
  const dep = sn(fd, 'deposit_pct') ?? 30;
  if (!(dep >= 0 && dep <= 100)) return { error: 'Kapora oranı 0-100 arası olmalı.' };
  const v = { title: s(fd, 'title', 200), deposit_pct: dep, container_type: opt(s(fd, 'container_type', 30)), container_no: opt(s(fd, 'container_no', 200).toUpperCase()),
    seal_no: opt(s(fd, 'seal_no', 200)), vessel: opt(s(fd, 'vessel', 80)), pol: opt(s(fd, 'pol', 60)), pod: opt(s(fd, 'pod', 60)), incoterm: opt(s(fd, 'incoterm', 10)),
    pi_no: opt(s(fd, 'pi_no', 60)), pi_date: sd(fd, 'pi_date'), etd: sd(fd, 'etd'), eta: sd(fd, 'eta'), notes: opt(s(fd, 'notes', 2000)), updated_at: sql`now()` };
  if (v.title.length < 2) return { error: 'Konu boş olamaz.' };
  await sql`update import_files set ${sql(v as never)} where id = ${f.id}`;
  await syncPlan(f.id);
  await c.log('dosya_guncellendi', { dosya: f.file_no });
  revalidatePath(`/dosyalar/${f.file_no}`);
  return { ok: 'Kaydedildi. Ödenmemiş taksitlerin vadeleri güncellendi.' };
}

export async function saveItems(_: AState, fd: FormData): Promise<AState> {
  const c = await ctx('dosya');
  const f = await fileIdByNo(s(fd, 'no', 20));
  const p = parseItems(s(fd, 'items', 100000));
  if (p.error) return { error: p.error };
  await sql.begin(async tx => {
    await tx`delete from import_items where file_id = ${f.id}`;
    for (const it of p.items!) await tx`insert into import_items ${tx({ ...it, file_id: f.id })}`;
  });
  await syncPlan(f.id);
  await c.log('kalem_guncellendi', { dosya: f.file_no, kalem: p.items!.length });
  const u = await toProducts(c, f.file_no, f.supplier_id, p.items!);
  revalidatePath(`/dosyalar/${f.file_no}`);
  return { ok: 'Kalemler kaydedildi. Ödenmemiş kapora/bakiye tutarları yeni toplama göre güncellendi.' + u };
}

export async function changeStatus(_: AState, fd: FormData): Promise<AState> {
  const c = await ctx('dosya');
  const no = s(fd, 'no', 20), dir = s(fd, 'dir', 10), force = fd.get('force') === '1';
  const d = await loadFile(no);
  if (!d) return { error: 'Dosya bulunamadı.' };
  const to = dir === 'geri' ? d.f.status - 1 : d.f.status + 1;
  if (to < 0 || to > 6) return { error: 'Bu yönde geçilecek durum yok.' };
  if (dir !== 'geri') {
    const m = missingFor(to, d.have);
    if (m.length && !force) return { error: `“${STATUS[to]}” için eksik zorunlu belge: ${m.map(x => x.label).join(', ')}. Belgeler sekmesinden yükleyin ya da “Eksik belgeyle geçir” kutusunu işaretleyin.` };
    if (to === 1 && !d.payments.find(p => p.kind === 'kapora' && p.paid_at) && !force) return { error: 'Üretime geçmeden önce %30 kaporanın ödendi olarak işaretlenmesi beklenir (Ödemeler sekmesi).' };
    if (to === 3 && !d.payments.find(p => p.kind === 'bakiye' && p.paid_at) && !force) return { error: 'Yükleme sonrası “Yolda”ya geçmeden önce %70 bakiyenin ödenmiş olması beklenir (Ödemeler sekmesi).' };
  }
  await sql`update import_files set status = ${to}, updated_at = now() where id = ${d.f.id}`;
  if (to >= 4 && num(d.f.customs_stage) === 0) await sql`update import_files set customs_stage = 1 where id = ${d.f.id}`;
  await c.log('durum_degisti', { dosya: no, eski: STATUS[d.f.status], yeni: STATUS[to], eksik_belgeyle: force || undefined });
  revalidatePath(`/dosyalar/${no}`);
  return { ok: `Durum “${STATUS[to]}” yapıldı.` };
}

export async function updateCustoms(_: AState, fd: FormData): Promise<AState> {
  const c = await ctx('gumruk');
  const f = await fileIdByNo(s(fd, 'no', 20));
  const stage = sn(fd, 'customs_stage') ?? 0;
  if (!Number.isInteger(stage) || stage < 0 || stage > 6) return { error: 'Gümrük aşaması geçersiz.' };
  await sql`update import_files set customs_stage = ${stage}, customs_decl_no = ${opt(s(fd, 'customs_decl_no', 40))}, customs_line = ${opt(s(fd, 'customs_line', 30))}, updated_at = now() where id = ${f.id}`;
  await c.log('gumruk_guncellendi', { dosya: f.file_no, asama: CUSTOMS[stage] });
  revalidatePath(`/dosyalar/${f.file_no}`);
  return { ok: 'Gümrük bilgileri kaydedildi.' };
}

/** Özet'teki boş kutuları yüklü konşimento, fatura ve proformadan doldurur. Dolu olan hiçbir bilgi değişmez. */
export async function belgedenDoldur(_: AState, fd: FormData): Promise<AState> {
  const c = await ctx('dosya'), d = await loadFile(s(fd, 'no', 20)); if (!d) return { error: 'Dosya bulunamadı.' };
  const B = belgedenDegerler(d.docs), v: Record<string, string> = {};
  for (const k of DOLDURULUR) if (!String((d.f as Record<string, unknown>)[k] ?? '').trim() && B[k]) v[k] = B[k].v;
  if (!Object.keys(v).length) return { error: 'Belgelerde doldurulacak bilgi bulunamadı.' };
  // Aynı anda elle girilmiş bir değer ezilmesin: yazarken de yalnız boş alan güncellenir
  for (const [k, x] of Object.entries(v)) await sql`update import_files set ${sql({ [k]: x })}, updated_at = now() where id = ${d.f.id} and coalesce(${sql(k)}::text, '') = ''`;
  await syncPlan(d.f.id);
  await c.log('dosya_guncellendi', { dosya: d.f.file_no, belgeden: Object.keys(v) });
  revalidatePath(`/dosyalar/${d.f.file_no}`);
  return { ok: `${Object.keys(v).length} bilgi belgelerden dolduruldu. Kontrol edin.` };
}
