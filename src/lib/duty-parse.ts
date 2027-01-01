// Ticaret Bakanlığı'nın yayınladığı İthalat Rejimi (konsolide ek listeler) ve İlave Gümrük Vergisi (İGV) zip dosyalarını okur.
// Her listede "Diğer Ülkeler" (DÜ ya da son numaralı sütun) otomatik bulunur. Çin, tercihli ülke listelerinde olmadığı için bu sütun uygulanır.
import readXlsxFile from 'read-excel-file/node';
import { arsivAc } from './arsiv';

export type DutyRow = { code: string; text: string; pct: number | null; list: string };

const pad = (d: string) => (d.length === 11 ? '0' + d : d);
const DU = /^D\.?\s?Ü\.?$/i;
/** "Diğer Ülkeler" sütunu: başlıkta DÜ yazar ya da sütunlar 1'den numaralıdır ve son numara DÜ'dür (2026'da 7, 2027'de araya ülke grubu eklendiği için 8). */
export function duKolon(data: unknown[][]): { col: number; start: number } | null {
  const H = Math.min(10, data.length); let bas = H;
  for (let r = 0; r < H; r++) if (pad(String(data[r]?.[0] ?? '').replace(/\D/g, '')).length === 12) { bas = r; break; }   // ilk oran satırı
  for (let r = 0; r < bas; r++) { const i = (data[r] ?? []).findIndex(c => c != null && DU.test(String(c).trim())); if (i > 0) return { col: i, start: r + 1 }; }
  const no = new Map<number, { col: number; r: number }>();
  for (let r = 0; r < bas; r++) (data[r] ?? []).forEach((c, i) => { const s = String(c ?? '').trim(); if (i > 0 && /^\d{1,2}$/.test(s) && !no.has(Number(s))) no.set(Number(s), { col: i, r }); });
  const son = Math.max(0, ...no.keys()); if (son < 4) return null;
  for (let n = 1; n <= son; n++) if (!no.has(n) || (n > 1 && no.get(n)!.col <= no.get(n - 1)!.col)) return null;   // 1, 2, 3… eksiksiz ve soldan sağa değilse tahmin yürütülmez
  return { col: no.get(son)!.col, start: no.get(son)!.r + 1 };
}
function parseRate(t: string): number | null {
  const s = t.replace(/\(\d+\)/g, '').trim();
  if (!/^\d+([.,]\d+)?$/.test(s)) return null; // MIN/MAX EUR gibi bileşik oranlar: metin olarak gösterilir
  return Number(s.replace(',', '.'));
}

/** Zip içindeki xlsx dosyalarından GTİP → Diğer Ülkeler oranı. order: hangi listeler, hangi sırayla öncelikli. */
export async function parseDutyZip(zip: Buffer, kind: 'rejim' | 'igv'): Promise<{ rows: DutyRow[]; files: number }> {
  const all = (await arsivAc(zip)).filter(e => /\.xlsx$/i.test(e.name.toString('latin1')));
  const label = (raw: string) => {
    const n = raw.split('/').pop()!.replace(/\.xlsx$/i, '');
    if (kind === 'igv') return /EK.?1/i.test(n) ? 'İGV Ek-1' : 'İGV Ek-2/3';
    const m = n.match(/^\s*(I{1,3}|IV|V|VI{1,3})\s/i); return m ? `${m[1].toUpperCase()} sayılı liste` : n;
  };
  // İthalat Rejimi: II (sanayi) > I (tarım) > III; IV-VII özel uygulamalar (nihai kullanım vb.) alınmaz
  const rank = (l: string) => kind === 'igv' ? (l === 'İGV Ek-1' ? 0 : 1) : l.startsWith('II ') ? 0 : l.startsWith('I ') ? 1 : l.startsWith('III ') ? 2 : 9;
  const map = new Map<string, DutyRow>(); let files = 0;
  for (const e of all) {
    const list = label(e.name.toString('latin1').replace(/[^\x20-\x7e]/g, c => c));
    if (rank(list) >= 9) continue;
    const sheets = await readXlsxFile(e.data()) as unknown as { sheet: string; data: unknown[][] }[];
    files++;
    for (const sh of sheets) {
      const k = duKolon(sh.data); if (!k) continue; const { col, start } = k;
      for (let r = start; r < sh.data.length; r++) {
        const row = sh.data[r]; if (!row) continue;
        const d = pad(String(row[0] ?? '').replace(/\D/g, ''));
        if (d.length !== 12) continue;
        const raw = row[col]; if (raw == null || String(raw).trim() === '') continue;
        const text = String(raw).replace(/\s+/g, ' ').trim();
        const n: DutyRow = { code: d, text, pct: typeof raw === 'number' ? raw : parseRate(text), list };
        const old = map.get(d);
        if (!old || rank(list) < rank(old.list)) map.set(d, n);
      }
    }
  }
  return { rows: [...map.values()], files };
}
