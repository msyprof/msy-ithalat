// Not: Netlify arka plan fonksiyonunda da kullanılır ('server-only' yok).
// Dosya kaydedilince kalemler ürün kaydına alınır; tarife cetvelinde bulunan GTİP'ler onaylı işaretlenir (kullanıcı tercihi, 30.12.2026).
import { sql } from './db';
import { activeVersion, digits, dotted, type Alt } from './gtip';

type Item = { model: string; description: string | null; gtip: string | null; unit_weight_kg: number | null };
export type AutoResult = { added: number; approved: number; skipped: { model: string; why: string }[] };

export async function registerItems(items: Item[], supplierId: string, userId: string): Promise<AutoResult> {
  const uniq = [...new Map(items.map(i => [i.model.toUpperCase(), i])).values()]; const out: AutoResult = { added: 0, approved: 0, skipped: [] };
  if (!uniq.length) return out;
  const v = await activeVersion(), models = uniq.map(i => i.model.toUpperCase()), codes = uniq.map(i => digits(i.gtip)).filter(Boolean);
  const prods = await sql`select id, model, description, gtip, unit_weight_kg, gtip_approved_at from products where upper(model) = any(${models})`;
  const leaf = new Set(v && codes.length ? (await sql`select code from tariff_lines where version_id = ${v.id} and is_leaf and code = any(${codes})`).map(r => r.code as string) : []);
  const checks = v ? await sql`select distinct on (upper(model)) id, upper(model) as model, result, user_code, suggested_code, alternatives, decision from gtip_checks where version_id = ${v.id} and upper(model) = any(${models}) order by upper(model), checked_at desc` : [];
  await sql.begin(async t => {
    for (const i of uniq) {
      const m = i.model.toUpperCase(), d = digits(i.gtip), p = prods.find(x => String(x.model).toUpperCase() === m), k = checks.find(x => x.model === m), pd = digits(p?.gtip);
      // Yapay zekâ bu kodu uygun bulmadıysa kendiliğinden onaylanmaz; karar kullanıcıya kalır.
      const conflict = !!k && !k.decision && !!d && !!k.suggested_code && k.suggested_code !== d && !(k.alternatives as Alt[]).some(a => a.code === d && a.fit !== 'dusuk');
      const good = d.length === 12 && leaf.has(d) && !conflict;
      if (p?.gtip_approved_at && (!d || pd === d)) out.approved++;
      else if (p?.gtip_approved_at) out.skipped.push({ model: i.model, why: `ürün kartında onaylı kod farklı (${p.gtip})` });
      else if (!d) out.skipped.push({ model: i.model, why: 'GTİP girilmemiş' });
      else if (conflict) out.skipped.push({ model: i.model, why: 'yapay zekâ bu kodu uygun bulmadı, siz karar verin' });
      else if (!good) out.skipped.push({ model: i.model, why: d.length === 12 ? 'kod tarife cetvelinde yok' : 'GTİP 12 hane değil' });
      let id = p?.id as string | undefined;
      if (!p) { const [n] = await t`insert into products ${t({ supplier_id: supplierId, model: i.model, description: i.description || i.model, gtip: d.length === 12 ? dotted(d) : i.gtip, unit_weight_kg: i.unit_weight_kg })} returning id`; id = n.id; out.added++; }
      else await t`update products set unit_weight_kg = coalesce(unit_weight_kg, ${i.unit_weight_kg}), gtip = coalesce(gtip, ${i.gtip}) where id = ${p.id}`;
      if (good && !p?.gtip_approved_at) {
        const ok = k && !k.decision && (k.suggested_code === d || (k.alternatives as Alt[]).some(a => a.code === d));
        if (ok) await t`update gtip_checks set decision = 'onaylandi', decision_code = ${d}, decision_note = 'Dosya kaydedilirken otomatik onaylandı', decided_at = now(), decided_by = ${userId}, product_id = ${id!} where id = ${k.id}`;
        await t`update products set gtip = ${dotted(d)}, gtip_approved_at = now(), gtip_version_id = ${v!.id}, gtip_check_id = ${ok ? k.id : null} where id = ${id!}`;
        await t`update tariff_alerts set resolved_at = now(), resolved_by = ${userId} where resolved_at is null and product_id = ${id!}`;
        out.approved++;
      }
    }
  });
  return out;
}
/** Bir kez: bu özellikten önce girilmiş açık dosyaların kalemleri de ürün kaydına alınır. Sonrasında her dosya kaydında kendiliğinden eklenir. */
export async function backfillProducts(): Promise<string | null> {
  const [d] = await sql`select 1 from radar_sources where key = 'urun_aktarimi'`; if (d) return null;
  const [u] = await sql`select id from users where role = 'yonetici' order by created_at limit 1`; if (!u) return null;
  const files = await sql`select id, file_no, supplier_id from import_files where not is_historic order by created_at`; const out: string[] = [];
  for (const f of files) {
    const it = await sql`select model, description, gtip, unit_weight_kg from import_items where file_id = ${f.id} order by sort`;
    const r = await registerItems(it as unknown as Item[], f.supplier_id, u.id); if (r.added || r.approved) out.push(`${f.file_no}: ${autoText(r)}`);
  }
  await sql`insert into radar_sources (key, value, checked_at) values ('urun_aktarimi', ${sql.json({ sonuc: out })}, now()) on conflict (key) do nothing`;
  return out.join(' ') || 'eklenecek kalem yok';
}
export const autoText = (r: AutoResult) => `${r.approved} kalemin GTİP’i onaylı${r.added ? `, ${r.added} yeni ürün eklendi` : ''}.` + (r.skipped.length ? ` Onaylanmayan: ${r.skipped.map(x => `${x.model} (${x.why})`).join('; ')}.` : '');
