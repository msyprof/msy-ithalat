// Ticaret Bakanlığı'nın yayınladığı İthalat Rejimi (konsolide ek listeler) ve İlave Gümrük Vergisi (İGV) zip dosyalarını okur.
// Her listede "Diğer Ülkeler" (7. kolon / DÜ) sütunu otomatik bulunur. Çin, tercihli ülke listelerinde olmadığı için bu sütun uygulanır.
import readXlsxFile from 'read-excel-file/node';
import { arsivAc } from './arsiv';

export type DutyRow = { code: string; text: string; pct: number | null; list: string };

const DU = /^(7|D\.?\s?Ü\.?)$/i;
const pad = (d: string) => (d.length === 11 ? '0' + d : d);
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
      let col = -1, start = 0;
      for (let r = 0; r < Math.min(10, sh.data.length) && col < 0; r++) sh.data[r].forEach((c, i) => { if (col < 0 && c != null && DU.test(String(c).trim())) { col = i; start = r + 1; } });
      if (col < 0) continue;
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
