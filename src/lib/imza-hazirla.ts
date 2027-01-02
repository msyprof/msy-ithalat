import 'server-only';
// Fabrikaya gidecek declaration'ları dosyanın güncel taslaklarından hazırlar.
import { sql } from './db';
import { loadFile } from './files';
import { customsPack } from './customs-docs';
import { todayIst } from './domain';
import { dateWindow, type Draft } from './declaration';
import { initialFields, ithalatciDoldur, lines, type Importer } from './beyan-alan';
import type { Grup } from './imza';
import { bugunCin } from './beyan-pdf';

/** Fatura kesilmiş veya mal yüklenmişse yeni declaration imzalatılmaz; yalnızca önceden imzalanmış olan istenir. */
export const gecKaldi = (d: Draft, today: string) => { const hi = dateWindow(d.dates).hi; return !!hi && today > hi; };

export async function hazirla(no: string, keys: string[] | null) {
  const d = await loadFile(no); if (!d) return null;
  const P = await customsPack(d.f, d.items, d.docs, d.approvedCe, d.prodDirs), today = todayIst();
  const [imp] = await sql`select value from app_settings where key = 'ithalatci'`;
  const rows = await sql`select model, fields from doc_drafts where file_id = ${d.f.id}`;
  const sel = P.drafts.filter(x => !x.optional && (keys ? keys.includes(x.draft.key) : x.unsigned.length > 0));
  const gruplar: Grup[] = sel.map(({ draft }) => {
    const sf = rows.find(r => r.model === draft.key && r.fields?.v === '2')?.fields ?? {};
    return { key: draft.key, models: draft.models, name: draft.productName, fields: initialFields(draft, sf, today, String((imp?.value as Importer)?.teknik ?? '')), importer: ithalatciDoldur(imp?.value as Importer, P.importerHint), moduleA: draft.moduleA, needsTechFile: draft.needsTechFile };
  });
  return { fileId: d.f.id as string, gruplar, bos: gruplar.filter(g => !lines(g.fields.directives).length).map(g => g.name), gec: sel.some(x => gecKaldi(x.draft, bugunCin())), hi: sel[0] ? dateWindow(sel[0].draft.dates).hi : null };
}

export function mesaj(mode: 'yeni' | 'eski', url: string, names: string[]) {
  const l = names.map(n => `- ${n}`).join('\n');
  return mode === 'yeni'
    ? `Hello,\nOur customs file for this order needs the signed EU Declaration of Conformity for:\n${l}\n\nPlease open the link, check each document, then sign, stamp and write the date you actually sign. Upload the scanned copy on the same page. No account is needed. We need it before the goods are loaded.\n${url}\n\n您好，\n本批货物清关需要以上产品的欧盟符合性声明（DoC）。请打开链接，核对内容后由贵司签字、盖章，并填写实际签署日期，然后在同一页面上传扫描件。无需注册。请在装船前完成。\n\nThank you / 谢谢`
    : `Hello,\nCustoms has asked for the EU Declaration of Conformity that you signed before this shipment, for:\n${l}\n\nPlease upload the original signed copy here. No account is needed.\n${url}\nIf you did not sign one before shipment, please tell us. Please do not make a new one with an old date.\n\n您好，\n清关需要贵司在装船前已签署的欧盟符合性声明（DoC），产品如上。请通过链接上传原签署文件，无需注册。如装船前没有签署，请直接告诉我们，请勿补做并填写以前的日期。\n\nThank you / 谢谢`;
}

/** Yeni declaration imzalatılabilecek son gün (fatura / yükleme). */
export async function sonGun(no: string) {
  const d = await loadFile(no); if (!d) return null;
  const P = await customsPack(d.f, d.items, d.docs, d.approvedCe, d.prodDirs); return P.drafts[0]?.window.hi ?? null;
}
/** Bağlantı gönderildikten sonra fatura kesildiyse veya mal yüklendiyse artık yeni belge verilmez. */
export async function gecerliMod(i: { mode: 'yeni' | 'eski'; file_no: string }): Promise<'yeni' | 'eski'> {
  if (i.mode === 'eski') return 'eski'; const hi = await sonGun(i.file_no); return hi && bugunCin() > hi ? 'eski' : 'yeni';
}
