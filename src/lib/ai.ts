// Not: Bu dosya Netlify arka plan fonksiyonunda (netlify/functions/ai-job-background) da kullanıldığı için 'server-only' işaretlenmedi; yalnızca sunucuda içe aktarılır.
// Belgeleri yapay zekâ ile okuyup yapılandırılmış veriye çevirir.
// Sağlayıcı: Anthropic Claude API (canlı) veya "mock" (yalnızca test: belgenin içine gömülü örnek veriyi okur).
import readXlsxFile from 'read-excel-file/node';
import { sql } from './db';
import { AsyncLocalStorage } from 'node:async_hooks';

/** Yapay zekâ çağrısının bağlamı (harcama kaydında hangi iş/dosya/kullanıcı için olduğu görünsün). */
export const aiCtx = new AsyncLocalStorage<{ ref?: string; file_id?: string | null; user_id?: string | null }>();
export const withAi = <T>(c: { ref?: string; file_id?: string | null; user_id?: string | null }, f: () => Promise<T>) => aiCtx.run({ ...aiCtx.getStore(), ...c }, f);

export type Extracted = Record<string, unknown> & { confidence?: number };

const COMMON = `Return ONLY one JSON object, no prose. Use null for anything not present. Numbers as plain numbers (no thousands separators, dot decimal). Dates as YYYY-MM-DD. Keep model codes exactly as printed. Add "confidence" (0..1) for how sure you are overall and "notes" (short, Turkish) for anything unclear.`;
const ITEMS = `"items": [{"model": string, "description": string, "qty": number, "unit_price": number|null, "amount": number|null, "cartons": number|null, "gross_weight_kg": number|null}]`;
const PROMPTS: Record<string, string> = {
  PI: `This is a Proforma Invoice from a Chinese supplier. Extract: {"doc_no","date","seller","seller_address","buyer","buyer_address","currency","incoterm","port_of_loading","port_of_discharge","payment_terms", ${ITEMS}, "total_qty","total_amount"}.`,
  CI: `This is a Commercial Invoice. Extract: {"doc_no","date","seller","seller_address","buyer","buyer_address","currency","incoterm","port_of_loading","port_of_discharge","container_no","seal_no","vessel", ${ITEMS}, "total_qty","total_amount"}.`,
  PL: `This is a Packing List. Extract: {"doc_no","date","seller","buyer","port_of_loading","port_of_discharge","container_no","seal_no", ${ITEMS}, "total_qty","packages","gross_weight_kg","net_weight_kg","cbm"}.`,
  BL: `This is a Bill of Lading. Extract: {"bl_no","date","shipped_on_board_date" (the "shipped on board" / "laden on board" date if printed, else null),"shipper","consignee","notify_party","vessel","voyage","port_of_loading","port_of_discharge","container_no","seal_no","packages","gross_weight_kg","cbm","description_of_goods","hs_codes": string[] (every HS / HTS / customs tariff code printed anywhere on the bill, digits only, one per element; [] if none is printed),"freight_terms"}.`,
  KD: `This is a bank payment slip / SWIFT message (MT103) for an import payment. Extract: {"payment_date","amount","currency","sender","beneficiary","beneficiary_bank","reference","invoice_ref"}.`,
  BD: `This is a bank payment slip / SWIFT message (MT103) for an import payment. Extract: {"payment_date","amount","currency","sender","beneficiary","beneficiary_bank","reference","invoice_ref"}.`,
  CE: `This is a CE certificate issued by a test / certification body (e.g. Certificate of Conformity, Attestation of Conformity, Verification of Compliance). Extract: {"cert_kind":"Certificate","cert_no" (the number of THIS certificate / attestation, e.g. "M8A 126692 0003 Rev. 00"; not the test report number),"issuer" (the test / certification body, e.g. "TÜV SÜD Product Service GmbH"),"holder","manufacturer","manufacturer_address","product_name","brand","models_covered": string[] (every model number separately, one per element),"directives": string[],"standards": string[] (exactly as printed),"rated_voltage": string|null (rated voltage of the product, e.g. "21V d.c."),"issue_date","expiry_date","report_refs": string[] (test report numbers referred to)}.`,
  UB: `This is an EU / EC Declaration of Conformity (DoC) signed by the manufacturer. Extract: {"cert_kind":"DoC","manufacturer","manufacturer_address","product_name","brand","production_year","serial_no","models_covered": string[],"directives": string[],"standards": string[] (exactly as printed, including year/amendment e.g. \"EN 62841-1:2015+A11:2022\"),"issue_date","signatory","signed": boolean (true ONLY if a handwritten/scanned signature or a company stamp/chop is actually visible; a printed name, dotted line or empty signature box is false),"place_of_issue": string|null,"tech_file_person": string|null (name and address of the person authorised to compile the technical file, if printed),"doc_no": string|null (declaration reference number),"report_refs": string[] (test report / certificate numbers referred to)}.`,
  TR: `This is a product test report or certificate (EMC / Machinery / LVD / RoHS etc.). Extract: {"cert_kind": one of "EMC","MD","LVD","RoHS","Battery","Other","report_no","issuer_lab","applicant","manufacturer","manufacturer_address","product_name","models_covered": string[],"standards": string[],"directives": string[],"brand" (trade mark, null if none),"rated_voltage": string|null (rated voltage of the tested product, e.g. "21V d.c."),"issue_date","expiry_date" (only if printed),"result": "pass"|"fail"|null,"approval_no": string|null (only for an EU type-approval certificate of an engine: the full EU type-approval number exactly as printed, e.g. "e24*2016/1628*2021/1398SHB1/P*0523*00"),"approval_authority": string|null (authority that granted it, e.g. "NSAI"),"lwa_measured": number|null (only in a noise / sound power report: measured sound power level LWA in dB),"lwa_guaranteed": number|null (guaranteed or declared sound power level LWA,d in dB)}.`,
  ET: `This is a photo of a product label or carton label of a power tool imported into Türkiye. Extract: {"label_type":"urun"|"koli","brand","model" (model number exactly as printed on the label, e.g. "MSY 8520S"; null if not visible),"product_name","voltage","power_or_speed","ce_mark": boolean,"weee_mark": boolean,"importer_info": boolean (name/address of the Turkish importer visible),"manufacturer_info": boolean,"manufacturer_name": string|null (company name printed as manufacturer / producer, exactly; NOT the importer),"batch_or_serial": boolean,"production_year": string|null (year or month/year of manufacture printed on the label),"made_in","turkish_text": boolean,"qty_in_carton": number|null,"gross_weight_kg": number|null,"carton_no": string|null,"labels": [{"label_type":"urun"|"koli","brand","model","product_name","voltage","manufacturer_name","ce_mark": boolean,"weee_mark": boolean,"importer_info": boolean,"manufacturer_info": boolean,"batch_or_serial": boolean}]}. One image often contains SEVERAL different labels (e.g. the tool, its battery pack and its charger, or two tools). The top-level fields describe the main (largest / titled) label; "labels" must list EVERY distinct label in the image, one element per different model number, including the main one. Copy each model number exactly as printed on that label; never guess one that is not readable (use null).`,
};
export const aiSupportsType = (t: string) => t in PROMPTS;
export const aiSupportsMime = (m: string) => /^(application\/pdf|image\/(jpeg|png|webp))$/.test(m) || m.includes('spreadsheetml');

/** Test raporları 50-100 sayfa olabilir; model, standart, tarih ve sonuç ilk sayfalardadır. Yalnızca onlar okutulur (hız ve maliyet). */
async function firstPages(buf: Buffer, max: number): Promise<Buffer> {
  try {
    const { PDFDocument } = await import('pdf-lib');
    const src = await PDFDocument.load(buf, { updateMetadata: false }); if (src.getPageCount() <= max) return buf;
    const out = await PDFDocument.create(); for (const p of await out.copyPages(src, Array.from({ length: max }, (_, i) => i))) out.addPage(p);
    return Buffer.from(await out.save());
  } catch { return buf; }   // şifreli/bozuk PDF: olduğu gibi gönder
}

async function asContent(buf: Buffer, mime: string) {
  if (mime === 'application/pdf') return [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: buf.toString('base64') } }];
  if (mime.startsWith('image/')) return [{ type: 'image', source: { type: 'base64', media_type: mime, data: buf.toString('base64') } }];
  if (mime.includes('spreadsheetml')) {
    const sheets = await readXlsxFile(buf);
    const text = sheets.map(s => `# Sayfa: ${s.sheet}\n` + s.data.slice(0, 400).map(r => r.map(c => c == null ? '' : String(c)).join('\t')).join('\n')).join('\n\n');
    return [{ type: 'text', text: 'Spreadsheet content (tab separated):\n' + text.slice(0, 150_000) }];
  }
  throw new Error('Bu dosya türü yapay zekâ ile okunamıyor');
}

export function parseJson(text: string): Extracted {
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('Yapay zekâ cevabı JSON değil');
  return JSON.parse(text.slice(a, b + 1));
}

// Gerçek anahtar tanımlıysa her zaman gerçek yapay zekâ kullanılır; test modu yalnızca anahtar yokken geçerlidir.
export function aiProvider() { return process.env.ANTHROPIC_API_KEY ? 'anthropic' : process.env.AI_PROVIDER === 'mock' ? 'mock' : 'yok'; }
export const aiModel = () => process.env.AI_MODEL || 'claude-sonnet-5-5';

export async function extract(docType: string, buf: Buffer, mime: string): Promise<{ data: Extracted; model: string }> {
  const p = aiProvider();
  if (p === 'mock') {
    // Test modu: örnek belgelerin içine gömülü "MSY-MOCK-JSON:{...}:END" verisini okur. Gerçek belgede çalışmaz.
    const m = buf.toString('latin1').match(/MSY-MOCK-JSON:(\{[\s\S]*?\}):END/);
    if (!m) throw new Error('Test modunda yalnızca örnek belgeler okunabilir');
    await new Promise(r => setTimeout(r, 300));
    return { data: JSON.parse(Buffer.from(m[1], 'latin1').toString('utf8')), model: 'test-modu' };
  }
  if (p === 'yok') throw new Error('Yapay zekâ anahtarı (ANTHROPIC_API_KEY) henüz tanımlı değil');
  const prompt = PROMPTS[docType];
  if (!prompt) throw new Error('Bu belge türü için yapay zekâ okuması tanımlı değil');
  if (docType === 'TR' && mime === 'application/pdf') buf = await firstPages(buf, 15);
  const { text, model } = await callClaude([...await asContent(buf, mime), { type: 'text', text: prompt + '\n' + COMMON }],
    'You extract data from import/trade documents for an import management system. Be exact; never invent values.', 4000, { feature: 'belge' });
  return { data: parseJson(text), model };
}

/** Claude'a tek mesaj gönderir, metin cevabı döndürür. Hata mesajları Türkçe. */
export async function callClaude(content: unknown[], system: string, maxTokens = 2000, extra: AiExtra = {}): Promise<{ text: string; model: string; content: Record<string, unknown>[]; stop: string }> {
  return claudeMessages([{ role: 'user', content }], system, maxTokens, extra);
}

/** Çok adımlı mesajlaşma (ör. web araması "pause_turn" ile durursa devam ettirmek için). */
export type AiExtra = { tools?: unknown[]; timeoutMs?: number; feature?: string };

// Paralel yapay zekâ çağrıları aynı anda veritabanına yazmasın: tek bağlantılı havuzda (Supabase pooler) eşzamanlı sorgu takılıyor.
let dbChain: Promise<unknown> = Promise.resolve();
const oneByOne = <T,>(f: () => Promise<T>): Promise<T> => { const p = dbChain.then(f, f); dbChain = p.catch(() => null); return p; };

/** Bu ayki yapay zekâ harcaması ve bütçe ayarı. */
export async function aiBudget() {
  const [b] = await sql`select value from app_settings where key = 'ai_butce'`;
  const [u] = await sql`select coalesce(sum(cost_usd), 0)::float as spent from ai_usage where at >= date_trunc('month', now() at time zone 'Europe/Istanbul') at time zone 'Europe/Istanbul'`;
  const v = (b?.value ?? {}) as { aylik_usd?: number; tum_isleri_durdur?: boolean };
  const limit = Number(v.aylik_usd ?? 15);
  return { limit, spent: Number(u?.spent ?? 0), stopAll: !!v.tum_isleri_durdur, over: limit > 0 && Number(u?.spent ?? 0) >= limit };
}

/** Anthropic kalan bakiyeyi dışarı vermez: yöneticinin yazdığı bakiyeden, o andan sonraki kayıtlı harcama düşülür. */
export async function aiBalance() {
  const [r] = await sql`select (b.value->>'usd')::float as usd, (b.value->>'at')::timestamptz as at,
    (select coalesce(sum(cost_usd), 0)::float from ai_usage where at >= (b.value->>'at')::timestamptz) as spent,
    (select coalesce(sum(cost_usd), 0)::float from ai_usage where at > now() - interval '14 days') as d14, (select greatest(1, least(14, extract(epoch from now() - min(at)) / 86400))::float from ai_usage) as gun
    from app_settings b where b.key = 'ai_bakiye'`;
  if (!r) return null;
  const left = Math.max(0, r.usd - r.spent), perDay = r.d14 / (r.gun ?? 14);
  return { left, at: r.at as Date, low: left < 5, days: perDay > 0.001 ? Math.floor(left / perDay) : null };
}

/** Radar işleri bütçe aşılınca durur. Diğer işler (belge okuma, GTİP) yalnızca "tüm işleri durdur" açıksa durur. */
async function checkBudget(feature: string) {
  try {
    const b = await aiBudget();
    if (b.over && (feature.startsWith('radar') || b.stopAll))
      throw new Error(`Aylık yapay zekâ bütçesi doldu (${b.spent.toFixed(2)} $ / ${b.limit} $). Radar > Ayarlar bölümünden artırabilirsiniz.`);
  } catch (e) { if (String((e as Error).message).startsWith('Aylık')) throw e; /* ayar okunamadıysa işi engelleme */ }
}

async function logUsage(feature: string, model: string, usage: Record<string, unknown> | undefined) {
  try {
    const u = usage ?? {};
    const inTok = Number(u.input_tokens ?? 0) + Number(u.cache_creation_input_tokens ?? 0) * 1.25 + Number(u.cache_read_input_tokens ?? 0) * 0.1;
    const outTok = Number(u.output_tokens ?? 0);
    const searches = Number((u.server_tool_use as Record<string, unknown> | undefined)?.web_search_requests ?? 0);
    const [p] = await sql`select value from app_settings where key = 'ai_fiyat'`;
    const f = (p?.value ?? {}) as { girdi_mtok?: number; cikti_mtok?: number; arama_adet?: number };
    const cost = inTok / 1e6 * Number(f.girdi_mtok ?? 2) + outTok / 1e6 * Number(f.cikti_mtok ?? 10) + searches * Number(f.arama_adet ?? 0.01);
    const c = aiCtx.getStore() ?? {};
    await sql`insert into ai_usage ${sql({ feature, model, input_tokens: Math.round(inTok), output_tokens: outTok, web_searches: searches, cost_usd: Math.round(cost * 10000) / 10000, ref: c.ref?.slice(0, 200) ?? null, file_id: c.file_id ?? null, user_id: c.user_id ?? null })}`;
  } catch (e) { console.error('ai-usage', (e as Error).message); }
}

export async function claudeMessages(messages: { role: string; content: unknown }[], system: string, maxTokens = 2000, extra: AiExtra = {}): Promise<{ text: string; model: string; content: Record<string, unknown>[]; stop: string }> {
  if (aiProvider() !== 'anthropic') throw new Error('Yapay zekâ anahtarı (ANTHROPIC_API_KEY) henüz tanımlı değil');
  const feature = extra.feature ?? 'diger';
  await oneByOne(() => checkBudget(feature));
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY!, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: aiModel(), max_tokens: maxTokens, system, messages, ...(extra.tools ? { tools: extra.tools } : {}) }),
    signal: AbortSignal.timeout(extra.timeoutMs ?? 55_000),
  });
  if (!r.ok) {
    let msg = '';
    try { const e = await r.json(); msg = String(e?.error?.message ?? '').slice(0, 200); } catch { /* gövde okunamadı */ }
    console.error('anthropic', r.status, msg);
    const tr = /credit balance/i.test(msg) ? 'Claude hesabında kredi yok — Console > Billing bölümünden kredi yüklenmeli'
      : /model/i.test(msg) ? 'Model adı geçersiz (AI_MODEL)'
      : r.status === 401 ? 'API anahtarı geçersiz'
      : r.status === 429 ? 'Kullanım sınırı aşıldı, biraz sonra tekrar deneyin' : '';
    throw new Error(`Yapay zekâ servisi hata verdi (${r.status})${tr ? ': ' + tr : msg ? ': ' + msg : ''}`);
  }
  const j = await r.json();
  await oneByOne(() => logUsage(feature, String(j.model ?? aiModel()), j.usage));
  const text = (j.content ?? []).filter((c: { type: string }) => c.type === 'text').map((c: { text: string }) => c.text).join('');
  return { text, model: j.model ?? aiModel(), content: j.content ?? [], stop: String(j.stop_reason ?? '') };
}
