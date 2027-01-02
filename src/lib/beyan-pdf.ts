import 'server-only';
// Declaration PDF'i: her ürün grubu ayrı A4 sayfadan başlar. İmza tarihi boş bırakılır; imzalayan, imzaladığı günü yazar.
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { REGULAR, BOLD, ITALIC } from './fonts/liberation';
import { dirName } from './declaration';
import { importerLine, lines, type Fields, type Importer } from './beyan-alan';

export type PdfDoc = { fields: Fields; importer: Importer; moduleA: boolean; needsTechFile: boolean };
export const bugunCin = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
const W = 595.28, H = 841.89, M = 52, K = rgb(0, 0, 0), G = rgb(.3, .3, .3);
export async function declarationPdf(docs: PdfDoc[], title: string): Promise<Buffer> {
  const pdf = await PDFDocument.create(); pdf.registerFontkit(fontkit); pdf.setTitle(title); pdf.setCreator('MSY');
  const F = async (b: string) => pdf.embedFont(Buffer.from(b, 'base64'), { subset: true });
  const [R, B, I] = [await F(REGULAR), await F(BOLD), await F(ITALIC)];
  const clean = (s: string) => s.replace(/[\t\r]/g, ' ').replace(/[^\x20-\u017f\u2010-\u2026\u20ac]/g, '?');
  for (const d of docs) {
    const v = d.fields; let page: PDFPage = pdf.addPage([W, H]), y = H - M; const first = page;
    const need = (h: number) => { if (y - h < M) { page = pdf.addPage([W, H]); y = H - M; } };
    // Karışık yazı tipli paragraf: kelime kelime satırlara böler
    const para = (parts: [string, PDFFont, boolean?][], x: number, size = 9.6, gap = 3) => {
      const words = parts.flatMap(([t, f, g]) => clean(t).split(/(?<= )/).filter(Boolean).map(w => ({ w, f, g })));
      const max = W - M - x, lh = size * 1.36; let row: typeof words = [], len = 0;
      const flush = () => { need(lh); y -= lh; let cx = x; for (const p of row) { page.drawText(p.w, { x: cx, y, size, font: p.f, color: p.g ? G : K }); cx += p.f.widthOfTextAtSize(p.w, size); } row = []; len = 0; };
      for (let p of words) { let l = p.f.widthOfTextAtSize(p.w, size); if (len + l > max && row.length) flush();
        while (l > max) { let k = p.w.length; while (p.f.widthOfTextAtSize(p.w.slice(0, k), size) > max) k--; row.push({ ...p, w: p.w.slice(0, k) }); flush(); p = { ...p, w: p.w.slice(k) }; l = p.f.widthOfTextAtSize(p.w, size); }
        row.push(p); len += l; }
      if (row.length) flush(); y -= gap;
    };
    const center = (t: string, f: PDFFont, s: number) => { y -= s * 1.35; page.drawText(clean(t), { x: (W - f.widthOfTextAtSize(clean(t), s)) / 2, y, size: s, font: f, color: K }); };
    center('EU DECLARATION OF CONFORMITY', B, 15); center('AB UYGUNLUK BEYANI', I, 11); center(`No: ${v.docNo}`, R, 8.5); y -= 7;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1.2, color: K }); y -= 6;
    let n = 0; const blank = (s: string, w = 38) => s.trim() || '.'.repeat(w);
    const item = (parts: [string, PDFFont, boolean?][], subs: [string, PDFFont, boolean?][][] = []) => { n++; need(26); const y0 = y; para(parts, M + 18, 9.6, subs.length ? 1 : 3); const py = y0 - 9.6 * 1.36; (py > 0 ? page : page).drawText(`${n}.`, { x: M, y: y0 > y ? py : y, size: 9.6, font: R }); subs.forEach((s, i) => para([['•  ', R], ...s], M + 28, 9.2, i === subs.length - 1 ? 4 : 0)); };
    item([['Product / Ürün: ', B], [v.productName, R]], []); 
    para([['Brand / Marka: ', B], [blank(v.brand, 20), R], ['   Model / Type: ', B], [v.model, R], ...(v.serial ? [['   Serial / Batch: ', B], [v.serial, R]] as [string, PDFFont][] : []), ['   Year / Yıl: ', B], [v.year, R]], M + 18);
    item([['Manufacturer / Üretici: ', B], [blank(v.manufacturer), R]]); para([['Address / Adres: ', B], [blank(v.address, 70), R]], M + 18);
    item([['Importer in Türkiye / Türkiye’deki ithalatçı: ', B], [importerLine(d.importer), R]]);
    if (d.needsTechFile) item([['Person authorised to compile the technical file (name, address) / Teknik dosyayı hazırlamaya yetkili kişi: ', B], [blank(v.techFile, 80), R]]);
    item([['This declaration of conformity is issued under the sole responsibility of the manufacturer. ', R], ['Bu uygunluk beyanı yalnızca üreticinin sorumluluğu altında düzenlenmiştir.', I, true]]);
    item([['The object of the declaration described above is in conformity with the relevant Union harmonisation legislation: ', R], ['Yukarıda tanımlanan beyan konusu ürün aşağıdaki ilgili mevzuata uygundur:', I, true]], lines(v.directives).map(x => { const t = dirName(x)[1]; return [[x, R], ...(t !== x ? [[' — ' + t, I, true]] : [])] as [string, PDFFont, boolean?][]; }));
    item([['References to the relevant harmonised standards used / Uygulanan uyumlaştırılmış standartlar:', R]], lines(v.standards).map(x => [[x, R]]));
    if (d.moduleA) item([['Conformity assessment under Regulation (EU) 2023/1230: internal production control (Module A). ', R], ['2023/1230/AB kapsamında uygunluk değerlendirmesi: iç üretim kontrolü (Modül A).', I, true]]);
    if (lines(v.basis).length) item([['Certificates and test reports / Sertifika ve test raporları:', R]], lines(v.basis).map(x => [[x, R]]));
    if (v.noise?.trim()) item([['Noise emission / Gürültü emisyonu (2000/14/EC): ', B], [v.noise, R]]);
    need(128); y -= 6; page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: .6, color: G }); y -= 4;
    para([['Signed for and on behalf of / Adına imzalayan: ', R], [blank(v.manufacturer), B]], M);
    para([['Place and date of issue / Yer ve tarih: ', R], [blank(v.place, 26), B], [',  ______ / ______ / __________', B]], M, 9.6, 0);
    para([['(day / month / year — the real date of signature / imzalandığı gerçek tarih)', I, true]], M, 7.6, 4);
    const by = y - 62; page.drawRectangle({ x: W - M - 190, y: by, width: 190, height: 58, borderColor: G, borderWidth: .7 }); page.drawText('Signature and company stamp / İmza ve kaşe', { x: W - M - 184, y: by + 47, size: 7.2, font: I, color: G });
    const s0 = y; para([['Name / Ad: ', R], [blank(v.signName, 34), B]], M); para([['Function / Görev: ', R], [blank(v.signTitle, 28), B]], M); y = Math.min(by, y, s0); void first;
  }
  return Buffer.from(await pdf.save());
}
