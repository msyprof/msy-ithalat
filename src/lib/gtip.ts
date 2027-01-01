// Not: Bu dosya Netlify arka plan fonksiyonunda (netlify/functions/ai-job-background) da kullanıldığı için 'server-only' işaretlenmedi; yalnızca sunucuda içe aktarılır.
// GTİP eşleştirme ve kontrol. Kurallar:
//  - Yapay zekâ YALNIZCA yüklü resmî tarife cetvelindeki kodlar arasından seçebilir; listede olmayan kod atılır.
//  - Bilgi yetersizse sonuç "eksik_bilgi" olur ve onay verilemez.
//  - Hiçbir kod kullanıcı onayı olmadan ürüne yazılmaz (bkz. decideGtip).
//  - Yapay zekâya yalnızca ürün adı, marka, model ve teknik özellikler gider; fiyat, tedarikçi ve belge gitmez.
import { sql } from './db';
import { aiProvider, callClaude } from './ai';
import { dotted } from './tariff-parse';
import { descKey } from './models';

export const digits = (c: unknown) => String(c ?? '').replace(/\D/g, '');
export { dotted };
export type GtipInput = { model: string; name: string; brand?: string; specs?: string; userCode?: string; fresh?: boolean };
export type Alt = { code: string; desc: string; fit: 'yuksek' | 'orta' | 'dusuk'; reason: string };
export type GtipCheck = {
  id: string; model: string; result: 'uyumlu' | 'uyumsuz' | 'oneri' | 'eksik_bilgi' | 'bulunamadi';
  user_code: string | null; user_desc: string | null; suggested_code: string | null; suggested_desc: string | null;
  alternatives: Alt[]; missing: string[]; reasoning: string; history: { code: string; source: string; date: string | null; checked: boolean }[];
  version: string; checked_at: string; decision: string | null; decision_code: string | null;
};

export async function activeVersion() {
  const [v] = await sql<{ id: number; name: string; leaf_count: number; loaded_at: Date }[]>`select id, name, leaf_count, loaded_at from tariff_versions where is_active order by id desc limit 1`;
  return v ?? null;
}

/** Aynı modelin geçmiş GTİP kayıtları (karşılaştırma içindir; tek başına doğruluk kanıtı sayılmaz). */
async function historyFor(model: string) {
  const out: GtipCheck['history'] = [];
  const appr = await sql`select decision_code, decided_at from gtip_checks where lower(model) = lower(${model}) and decision = 'onaylandi' order by decided_at desc limit 3`;
  for (const a of appr) out.push({ code: digits(a.decision_code), source: 'Onaylı GTİP kontrolü', date: a.decided_at?.toISOString?.() ?? null, checked: true });
  const items = await sql`select distinct on (digits) digits, file_no, pi_date from (select regexp_replace(coalesce(i.gtip,''), '\\D', '', 'g') as digits, f.file_no, f.pi_date from import_items i join import_files f on f.id = i.file_id where lower(i.model) = lower(${model}) and i.gtip is not null) x where digits <> '' order by digits, pi_date desc nulls last limit 5`;
  for (const i of items) if (!out.some(o => o.code === i.digits)) out.push({ code: i.digits, source: `İthalat dosyası ${i.file_no}`, date: i.pi_date?.toISOString?.() ?? null, checked: false });
  const [p] = await sql`select gtip, gtip_approved_at from products where lower(model) = lower(${model})`;
  if (p?.gtip && !out.some(o => o.code === digits(p.gtip))) out.push({ code: digits(p.gtip), source: 'Ürün kartı', date: null, checked: !!p.gtip_approved_at });
  return out;
}

type Line = { code: string; description: string; full_desc: string };
async function linesFor(versionId: number, headings: string[]) {
  if (!headings.length) return [] as Line[];
  return sql<Line[]>`select code, description, full_desc from tariff_lines where version_id = ${versionId} and is_leaf and heading in ${sql(headings)} order by code limit 600`;
}
async function lineByCode(versionId: number, code: string) {
  const [l] = await sql<Line[]>`select code, description, full_desc from tariff_lines where version_id = ${versionId} and code = ${code}`;
  return l ?? null;
}

/** Yapay zekâdan JSON cevap alır: kod bloğu, ön yazı veya dizi cevaplarını tolere eder; okunamazsa bir kez daha sorar. */
async function askJson(text: string, maxTokens: number): Promise<{ j: Record<string, unknown>; model: string }> {
  const tryParse = (t: string): Record<string, unknown> | null => {
    const body = t.replace(/```(?:json)?/gi, '');
    const a = body.indexOf('{'), b = body.lastIndexOf('}');
    if (a >= 0 && b > a) { try { return JSON.parse(body.slice(a, b + 1)); } catch { /* aşağıda */ } }
    const x = body.indexOf('['), y = body.lastIndexOf(']');
    if (x >= 0 && y > x) { try { const arr = JSON.parse(body.slice(x, y + 1)); if (Array.isArray(arr)) return { headings: arr }; } catch { /* yok */ } }
    return null;
  };
  let r = await callClaude([{ type: 'text', text }], SYSTEM, maxTokens, { feature: 'gtip' });
  let j = tryParse(r.text);
  if (!j) {
    console.error('gtip-json-1', r.text.slice(0, 300));
    r = await callClaude([{ type: 'text', text: text + '\n\nÖNEMLİ: Cevabın YALNIZCA tek bir JSON nesnesi olsun. Açıklama yazma, kod bloğu kullanma. Metinleri kısa tut.' }], SYSTEM, maxTokens + 1500, { feature: 'gtip' });
    j = tryParse(r.text);
    if (!j) { console.error('gtip-json-2', r.text.slice(0, 300)); throw new Error('Yapay zekâ cevabı okunamadı. Lütfen “Yeniden kontrol et” ile tekrar deneyin.'); }
  }
  return { j, model: r.model };
}

const SYSTEM = 'You are a customs tariff classification assistant for a Turkish importer of power tools, garden machinery and hardware. You classify goods in the Turkish Customs Tariff (TGTC, 12-digit GTİP, based on the Harmonized System and EU Combined Nomenclature). Apply the General Interpretative Rules (GIR 1-6). Be conservative: if the product information is not enough to decide between subheadings, say so. Answer ONLY with JSON. Write all human-readable text in Turkish.';
const productText = (i: GtipInput) => `Ürün adı: ${i.name || '—'}\nMarka: ${i.brand || '—'}\nModel: ${i.model || '—'}\nTeknik özellikler: ${i.specs || '—'}`;

/** Mock (yalnızca test): ürün adına göre sabit sonuç üretir. */
function mockDecide(i: GtipInput, cands: Line[]) {
  const t = `${i.name} ${i.specs}`.toLowerCase();
  if (/matkap|drill/.test(t) && !/akü|akulu|akülü|şebeke|kablolu|cordless|battery/.test(t)) return { result: 'eksik_bilgi', best: null, alts: [], missing: ['Güç kaynağı (akülü mü, şebekeden mi?)', 'Darbeli mi, düz matkap mı?'], reasoning: 'Matkap için alt pozisyon güç kaynağına göre değişir.' };
  const want = /parça|yedek|spare|part|assy/.test(t) ? '846799009000' : /tırpan|tirpan|brush|cutter/.test(t) ? '846789009000' : cands[0]?.code;
  return { result: 'x', best: want ?? null, alts: [{ code: want, fit: 'yuksek', reason: 'Test modu önerisi.' }], missing: [], reasoning: 'Test modu.' };
}

export async function checkGtip(input: GtipInput, userId: string): Promise<GtipCheck> {
  const v = await activeVersion();
  if (!v) throw new Error('Önce resmî tarife cetvelini yükleyin (Gümrük ve GTİP sayfası).');
  if (!input.model.trim() || !input.name.trim()) throw new Error('GTİP kontrolü için model ve ürün adı gerekli.');
  const user = digits(input.userCode);
  const userLine = user ? await lineByCode(v.id, user) : null;
  const free = input.model === 'SERBEST SORGU';
  const history = free ? [] : await historyFor(input.model);

  if (!free && !input.fresh) { const o = await reuseCheck(input, v, user, userLine, history, userId); if (o) return o; }

  let ai: { result: string; best: string | null; alts: { code: string; fit: string; reason: string }[]; missing: string[]; reasoning: string; userOk?: boolean | null };
  let aiModelName = 'test-modu';
  let cands: Line[] = [];
  if (aiProvider() === 'mock') {
    cands = await linesFor(v.id, ['8467']);
    const m = mockDecide(input, cands);
    ai = { ...m, userOk: m.best ? user === m.best : null };
  } else {
    // 1) Olası 4 haneli pozisyonlar
    const h = await askJson(`${productText(input)}\n\nBu ürün hangi 4 haneli Armonize Sistem pozisyonlarına girebilir (en fazla 4)? Yalnızca şu biçimde cevap ver: {"headings":["8467","8433"]}`, 800);
    const hs = Array.isArray(h.j.headings) ? (h.j.headings as unknown[]) : [];
    const heads = new Set<string>(hs.map(x => digits(x).slice(0, 4)).filter(x => x.length === 4).slice(0, 4));
    if (user.length >= 4) heads.add(user.slice(0, 4));
    for (const x of history) if (x.code.length >= 4) heads.add(x.code.slice(0, 4));
    cands = await linesFor(v.id, [...heads]);
    // 2) Resmî listedeki adaylar arasından seçim
    // Pozisyon başlığını bir kez yaz, satırlarda tekrarlama (daha kısa ve net istem)
    const byHead = new Map<string, Line[]>();
    for (const c of cands) { const k = c.code.slice(0, 4); if (!byHead.has(k)) byHead.set(k, []); byHead.get(k)!.push(c); }
    const list = [...byHead].map(([k, ls]) => { const head = ls[0].full_desc.split(' › ')[0]; return `## ${k.slice(0, 2)}.${k.slice(2)} ${head}\n` + ls.map(c => `${dotted(c.code)} | ${c.full_desc.split(' › ').slice(1).join(' › ') || c.description}`).join('\n'); }).join('\n\n');
    const hist = history.length ? history.map(x => `${dotted(x.code)} (${x.source}${x.checked ? ', önceden onaylanmış' : ', kontrol edilmemiş'})`).join('; ') : 'yok';
    const q = `${productText(input)}
Kullanıcının girdiği GTİP: ${user ? dotted(user) + (userLine ? ` — resmî tanım: ${userLine.full_desc}` : ' — RESMÎ CETVELDE BULUNAMADI') : 'girilmedi'}
Geçmiş kayıtlar (yalnızca karşılaştırma içindir, doğruluk kanıtı değildir): ${hist}

Resmî tarife cetvelinden (${v.name}) aday 12 haneli kodlar:
${list || '(aday yok)'}

Görev: Ürünü YALNIZCA yukarıdaki listedeki bir koda sınıflandır. Liste dışı kod yazma.
Ürün bilgisi alt pozisyonlar arasında karar vermeye yetmiyorsa "insufficient": true yap ve eksik bilgileri listele.
JSON: {"insufficient": boolean, "missing": [string], "best_code": "XXXX.XX.XX.XX.XX" | null, "user_code_ok": boolean | null, "alternatives": [{"code": string, "fit": "yuksek"|"orta"|"dusuk", "reason": string}], "reasoning": string}
"alternatives" en fazla 3 kod; en uygun kod ilk sırada. "reason" ve "reasoning" kısa (en fazla 2 cümle) ve Türkçe; tarife tanımına ve yorum kurallarına dayansın. Cevabın yalnızca JSON olsun.`;
    if (!cands.length) throw new Error('Bu ürün için resmî cetvelde aday kod bulunamadı. Ürün adını ve teknik özellikleri daha açık yazıp yeniden deneyin.');
    const { j, model: mName } = await askJson(q, 3000);
    aiModelName = mName;
    ai = { result: j.insufficient ? 'eksik_bilgi' : 'x', best: j.best_code ? digits(j.best_code) : null,
      alts: Array.isArray(j.alternatives) ? (j.alternatives as Record<string, unknown>[]).map(a => ({ code: digits(a.code), fit: String(a.fit ?? 'orta'), reason: String(a.reason ?? '') })) : [],
      missing: Array.isArray(j.missing) ? (j.missing as unknown[]).map(String).slice(0, 6) : [], reasoning: String(j.reasoning ?? ''), userOk: typeof j.user_code_ok === 'boolean' ? j.user_code_ok : null };
  }

  // Resmî listede olmayan kodları at (yapay zekâ kod uyduramaz)
  const valid = new Map(cands.map(c => [c.code, c]));
  const best = ai.best && valid.has(ai.best) ? ai.best : null;
  const alts: Alt[] = [];
  for (const a of [...(best ? [{ code: best, fit: 'yuksek', reason: ai.alts.find(x => x.code === best)?.reason || ai.reasoning }] : []), ...ai.alts]) {
    if (!valid.has(a.code) || alts.some(x => x.code === a.code)) continue;
    alts.push({ code: a.code, desc: valid.get(a.code)!.full_desc, fit: (['yuksek', 'orta', 'dusuk'].includes(a.fit) ? a.fit : 'orta') as Alt['fit'], reason: a.reason });
  }
  let result: GtipCheck['result'];
  if (ai.result === 'eksik_bilgi' || (!best && !alts.length)) result = 'eksik_bilgi';
  else if (!user) result = 'oneri';
  else if (!userLine || user.length !== 12) result = 'bulunamadi';
  else result = (user === best || (ai.userOk === true && alts.some(a => a.code === user))) ? 'uyumlu' : 'uyumsuz';
  if (result === 'eksik_bilgi' && !ai.missing.length) ai.missing = ['Ürünün ne işe yaradığı, güç kaynağı (benzinli / akülü / şebeke) ve temel teknik değerler'];

  const [p] = free ? [] : await sql`select id from products where lower(model) = lower(${input.model})`;
  const row = {
    model: input.model.trim().toUpperCase().slice(0, 80), product_id: p?.id ?? null,
    input: sql.json({ name: input.name, brand: input.brand ?? '', model: input.model, specs: input.specs ?? '' } as never),
    user_code: user || null, result, suggested_code: result === 'uyumlu' ? user : (best ?? alts[0]?.code ?? null),
    alternatives: sql.json(alts as never), missing: sql.json((result === 'eksik_bilgi' ? ai.missing : []) as never), reasoning: ai.reasoning.slice(0, 2000),
    history: sql.json(history as never), version_id: v.id, ai_model: aiModelName, checked_by: userId,
  };
  const [ins] = await sql`insert into gtip_checks ${sql(row)} returning id, checked_at`;
  return toCheck({ ...row, id: ins.id, checked_at: ins.checked_at, alternatives: alts, missing: row.result === 'eksik_bilgi' ? ai.missing : [], history, decision: null, decision_code: null }, v.name, userLine?.full_desc ?? null, row.suggested_code ? valid.get(row.suggested_code)?.full_desc ?? userLine?.full_desc ?? null : null);
}

/** Önceki kontrol varsa onu döndürür, yoksa null (yapay zekâ işi başlatılmadan önce bakılır). */
export async function previousCheck(i: GtipInput, userId: string) {
  const v = await activeVersion(); if (!v || !i.model.trim() || i.model === 'SERBEST SORGU') return null;
  const user = digits(i.userCode);
  return reuseCheck(i, v, user, user ? await lineByCode(v.id, user) : null, await historyFor(i.model), userId);
}

/** Aynı ürün bu cetvelle daha önce sorulduysa yapay zekâya yeniden sorulmaz; sonuç eski kontrolden alınır. */
async function reuseCheck(i: GtipInput, v: { id: number; name: string }, user: string, userLine: Line | null, history: GtipCheck['history'], userId: string): Promise<GtipCheck | null> {
  const key = descKey(i.name, i.model), sp = descKey(i.specs); if (!key) return null;
  const rows = await sql`select * from gtip_checks where version_id = ${v.id} and result in ('uyumlu','oneri','uyumsuz') and suggested_code is not null and model <> 'SERBEST SORGU' and coalesce(decision, '') <> 'kendi_kodu'
    order by (decision = 'onaylandi') desc nulls last, checked_at desc limit 300`;
  const c = rows.find(r => descKey(r.input?.name, r.model) === key && descKey(r.input?.specs) === sp && (!user || user === (r.decision_code ?? r.suggested_code) || user === r.user_code));
  if (!c) return null;
  const code = digits(c.decision_code ?? c.suggested_code), line = await lineByCode(v.id, code); if (!line) return null;
  const result: GtipCheck['result'] = !user ? 'oneri' : user === code ? 'uyumlu' : userLine ? 'uyumsuz' : 'bulunamadi';
  const alts = [...(c.alternatives as Alt[])].sort((a, b) => Number(b.code === code) - Number(a.code === code));
  const [p] = await sql`select id from products where lower(model) = lower(${i.model})`;
  const row = { model: i.model.trim().toUpperCase().slice(0, 80), product_id: p?.id ?? null, input: sql.json({ name: i.name, brand: i.brand ?? '', model: i.model, specs: i.specs ?? '' } as never), user_code: user || null, result, suggested_code: code,
    alternatives: sql.json(alts as never), missing: sql.json([] as never), reasoning: `Aynı ürün daha önce kontrol edilmişti (${c.model}); sonuç oradan alındı, yapay zekâ kullanılmadı. ${String(c.reasoning ?? '').replace(/^Aynı ürün daha önce.*?kullanılmadı\. /, '')}`.slice(0, 2000),
    history: sql.json(history as never), version_id: v.id, ai_model: 'önceki kontrol', checked_by: userId };
  const [ins] = await sql`insert into gtip_checks ${sql(row)} returning id, checked_at`;
  return toCheck({ ...row, id: ins.id, checked_at: ins.checked_at, alternatives: alts, missing: [], history, decision: null, decision_code: null }, v.name, userLine?.full_desc ?? null, line.full_desc);
}

function toCheck(r: Record<string, unknown>, version: string, userDesc: string | null, sugDesc: string | null): GtipCheck {
  return { id: String(r.id), model: String(r.model), result: r.result as GtipCheck['result'], user_code: (r.user_code as string) ?? null, user_desc: userDesc,
    suggested_code: (r.suggested_code as string) ?? null, suggested_desc: sugDesc, alternatives: (r.alternatives as Alt[]) ?? [], missing: (r.missing as string[]) ?? [],
    reasoning: String(r.reasoning ?? ''), history: (r.history as GtipCheck['history']) ?? [], version, checked_at: new Date(r.checked_at as string).toISOString(),
    decision: (r.decision as string) ?? null, decision_code: (r.decision_code as string) ?? null };
}

/** Kullanıcı kararı. GTİP ürüne yalnızca burada, kullanıcının onayıyla yazılır. */
export async function decideGtip(checkId: string, decision: 'onaylandi' | 'kendi_kodu', code: string, note: string, userId: string) {
  const [c] = await sql`select * from gtip_checks where id = ${checkId}`;
  if (!c) throw new Error('Kontrol kaydı bulunamadı.');
  if (c.decision) throw new Error('Bu kontrol için zaten karar verilmiş. Yeniden kontrol edin.');
  if (c.model === 'SERBEST SORGU') throw new Error('Serbest sorgu bir ürüne bağlı değildir; onay için ürünü kaydedip ürün sayfasından kontrol edin.');
  const d = digits(code);
  if (decision === 'onaylandi') {
    if (c.result === 'eksik_bilgi') throw new Error('Bilgi eksik olduğu için onay verilemez. Eksik bilgileri tamamlayıp yeniden kontrol edin.');
    const allowed = new Set<string>([c.suggested_code, ...(c.alternatives as Alt[]).map(a => a.code), c.result === 'uyumlu' ? c.user_code : null].filter(Boolean));
    if (!allowed.has(d)) throw new Error('Bu kod kontrol sonucunda yer almıyor.');
  } else {
    if (d.length !== 12) throw new Error('GTİP 12 hane olmalı.');
    if (note.trim().length < 5) throw new Error('Kendi kodunuzda kalmak için kısa bir gerekçe yazın.');
  }
  const [line] = await sql`select 1 from tariff_lines where version_id = ${c.version_id} and code = ${d} and is_leaf`;
  if (!line) throw new Error('Bu kod yüklü tarife cetvelinde yok.');
  await sql.begin(async t => {
    await t`update gtip_checks set decision = ${decision}, decision_code = ${d}, decision_note = ${note.slice(0, 500) || null}, decided_at = now(), decided_by = ${userId} where id = ${checkId}`;
    await t`update products set gtip = ${dotted(d)}, gtip_check_id = ${checkId}, gtip_approved_at = ${decision === 'onaylandi' ? t`now()` : null}, gtip_version_id = ${c.version_id} where lower(model) = lower(${c.model})`;
    await t`update tariff_alerts set resolved_at = now(), resolved_by = ${userId} where resolved_at is null and product_id in (select id from products where lower(model) = lower(${c.model}))`;
  });
  return { code: dotted(d), model: c.model as string };
}

/** Yeni cetvel yüklendiğinde kayıtlı ürünlerin GTİP'lerini yeniden kontrol eder (yapay zekâsız, kesin karşılaştırma). Kod değiştirmez; uyarı üretir. */
export async function recheckProducts(newId: number) {
  const prods = await sql`select p.id, p.model, p.gtip, p.gtip_version_id, ol.full_desc as old_desc from products p left join tariff_lines ol on ol.version_id = p.gtip_version_id and ol.code = regexp_replace(coalesce(p.gtip,''), '\\D', '', 'g') where p.gtip is not null and p.gtip <> ''`;
  let n = 0;
  for (const p of prods) {
    const d = digits(p.gtip);
    let kind: string | null = null; let detail: Record<string, unknown> = {};
    if (d.length !== 12) { kind = 'eksik_hane'; detail = { note: `Kayıtlı kod ${d.length} hane; beyan için 12 hane gerekir.` }; }
    else {
      const [l] = await sql`select full_desc from tariff_lines where version_id = ${newId} and code = ${d} and is_leaf`;
      if (!l) {
        let near = await sql`select code, full_desc from tariff_lines where version_id = ${newId} and is_leaf and code like ${d.slice(0, 8) + '%'} order by code limit 6`;
        // 7-8. hane de bölünmüş olabilir (2027: 8507.60.00 → 8507.60.10 / 90): son 4 hanesi aynı olanlar öne alınır
        if (!near.length) near = await sql`select code, full_desc from tariff_lines where version_id = ${newId} and is_leaf and code like ${d.slice(0, 6) + '%'} order by (right(code, 4) = ${d.slice(8)}) desc, code desc limit 6`;
        kind = 'kod_yok'; detail = { candidates: near.map(x => ({ code: x.code, desc: x.full_desc })) };
      } else if (p.old_desc && p.old_desc !== l.full_desc) { kind = 'tanim_degisti'; detail = { old: p.old_desc, new: l.full_desc }; }
    }
    if (kind) { await sql`insert into tariff_alerts ${sql({ product_id: p.id, version_id: newId, code: d, kind, detail: sql.json(detail as never) })} on conflict (product_id, version_id) do nothing`; n++; }
  }
  return { checked: prods.length, alerts: n };
}

export async function latestCheckFor(model: string) {
  const [c] = await sql`select c.*, v.name as vname from gtip_checks c left join tariff_versions v on v.id = c.version_id where lower(c.model) = lower(${model}) order by c.checked_at desc limit 1`;
  return c ?? null;
}
