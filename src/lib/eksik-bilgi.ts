// Özet sayfası: boş kalan bilgiler, neden gerektiği ve yüklü belgede varsa değeri.
import { fmtDate, konteynerler } from './domain';
type Rec = Record<string, any>;
export type EksikBilgi = { k: string; ad: string; neden: string; deger: string | null; belge: string | null; simdi: boolean };
const gun = (x: unknown) => { const t = x instanceof Date ? x.toISOString() : String(x ?? ''); return /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : null; };
const yazi = (x: unknown, n: number) => { const t = String(x ?? '').replace(/\s+/g, ' ').trim(); return t && !/^(n\/?a|null|-|—)$/i.test(t) ? t.slice(0, n) : null; };
const son = (docs: Rec[], t: string) => docs.filter(d => d.doc_type === t && !d.deleted_at && d.ai_data).sort((a, b) => String(b.uploaded_at).localeCompare(String(a.uploaded_at)))[0]?.ai_data as Rec | undefined;

/** Belgelerden okunan değerler: önce konşimento, sonra fatura ve çeki listesi; proforma bilgisi proformadan. */
export function belgedenDegerler(docs: Rec[]): Record<string, { v: string; belge: string }> {
  const o: Record<string, { v: string; belge: string }> = {}, B = [['BL', 'konşimento'], ['CI', 'fatura'], ['PL', 'çeki listesi']] as const;
  const al = (k: string, f: (d: Rec) => string | null, kay: readonly (readonly [string, string])[] = B) => { for (const [t, b] of kay) { const d = son(docs, t), v = d ? f(d) : null; if (v) { o[k] = { v, belge: b }; return; } } };
  al('container_no', d => konteynerler(d.container_no).join(', ') || null);
  al('seal_no', d => yazi(d.seal_no, 200)?.split(/[,;\s]+/).filter(Boolean).join(', ') ?? null);
  al('vessel', d => { const v = yazi(d.vessel, 60), y = yazi(d.voyage, 18); return v ? (y && !v.toUpperCase().includes(y.toUpperCase()) ? `${v} / ${y}` : v) : null; });
  al('pol', d => yazi(d.port_of_loading, 60)); al('pod', d => yazi(d.port_of_discharge, 60));
  al('etd', d => gun(d.shipped_on_board_date) ?? gun(d.date), [['BL', 'konşimento']]);
  al('pi_no', d => yazi(d.doc_no, 60), [['PI', 'proforma']]); al('pi_date', d => gun(d.date), [['PI', 'proforma']]);
  return o;
}
export const DOLDURULUR = ['container_no', 'seal_no', 'vessel', 'pol', 'pod', 'etd', 'pi_no', 'pi_date'] as const;

export function eksikBilgiler(f: Rec, items: Rec[], docs: Rec[], STATUS: readonly string[]): { liste: EksikBilgi[]; asama: string | null; farklar: string[] } {
  const B = belgedenDegerler(docs), bl = son(docs, 'BL'), st = Number(f.status), yuklendi = st >= 2 || !!bl, liste: EksikBilgi[] = [];
  const ekle = (k: string, ad: string, neden: string, simdi: boolean) => { if (yazi(f[k], 200) === null) liste.push({ k, ad, neden, simdi, deger: B[k] ? (/^\d{4}-\d{2}-\d{2}$/.test(B[k].v) ? fmtDate(B[k].v) : B[k].v) : null, belge: B[k]?.belge ?? null }); };
  ekle('eta', 'Tahmini varış (ETA)', 'Ardiye, ödeme ve belge hatırlatmaları ile hangi makine yönetmeliğinin geçerli olduğu bu tarihe göre hesaplanır. Acenteniz bildirir.', st >= 1);
  ekle('etd', 'Tahmini yükleme (ETD)', 'Bakiye vadesi ve “yüklemeden önce” hatırlatmaları için.', st >= 1);
  ekle('container_no', 'Konteyner no', 'Gemiyi takip etmek ve belgelerdeki numarayla karşılaştırmak için.', yuklendi);
  ekle('seal_no', 'Mühür no', 'Limanda mührün değişip değişmediğini kontrol etmek için.', yuklendi);
  ekle('vessel', 'Gemi / sefer', 'Varış takibi ve müşavire bildirim için.', yuklendi);
  ekle('pol', 'Yükleme limanı', 'Navlun ve belge karşılaştırması için.', yuklendi || st >= 1);
  ekle('pod', 'Varış limanı', 'Ardiye ve gümrük işlemleri bu limana göre yürür.', yuklendi || st >= 1);
  ekle('pi_no', 'Proforma no', 'Dosya listelerinde ve fabrikayla yazışmada görünen numara.', true);
  ekle('pi_date', 'Proforma tarihi', 'Ödeme planı ve fiyat geçmişi için.', true);
  const g = [...new Set(items.filter(i => String(i.gtip ?? '').replace(/\D/g, '').length !== 12).map(i => String(i.model)))];
  if (g.length) liste.push({ k: 'gtip', ad: 'GTİP (12 hane)', neden: `Vergi ve denetim bu koda göre çıkar. Eksik ürün: ${g.slice(0, 8).join(', ')}${g.length > 8 ? '…' : ''}. “Ürün kalemleri” sekmesinden girin.`, deger: null, belge: null, simdi: true });
  const yd = gun(bl?.shipped_on_board_date) ?? gun(bl?.date);
  const asama = bl && st < 3 ? `Konşimento yüklü${yd ? ` ve malın ${fmtDate(yd)} tarihinde yüklendiği yazıyor` : ''}, ama dosya “${STATUS[st]}” aşamasında görünüyor. “Durumu değiştir” bölümünden ilerletin; eksik ve hatırlatmalar aşamaya göre hesaplanır.` : null;
  const farklar: string[] = [], n = (x: unknown) => String(x ?? '').toUpperCase().replace(/\s/g, '');
  if (f.pi_no && B.pi_no && n(f.pi_no) !== n(B.pi_no.v)) farklar.push(`Proforma no: burada “${f.pi_no}”, yüklü proformada “${B.pi_no.v}” yazıyor.`);
  if (gun(f.pi_date) && B.pi_date && gun(f.pi_date) !== B.pi_date.v) farklar.push(`Proforma tarihi: burada ${fmtDate(gun(f.pi_date))}, yüklü proformada ${fmtDate(B.pi_date.v)}.`);
  const nk = konteynerler(bl?.container_no).length, tip = Number(String(f.container_type ?? '').match(/^(\d)×/)?.[1] ?? 0);
  if (nk && tip && nk !== tip) farklar.push(`Konteyner tipi: burada ${f.container_type}, konşimentoda ${nk} konteyner yazıyor. Maliyet ve navlun hesabı konteyner sayısına göre değişir.`);
  return { liste, asama, farklar };
}
