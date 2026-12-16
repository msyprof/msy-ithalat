// Ticaret Bakanlığı'nın yayınladığı "İstatistik Pozisyonlarına Bölünmüş Türk Gümrük Tarife Cetveli" zip dosyasını okur.
// Zip içinde her fasıl için eski biçim Excel (.xls) dosyası vardır; her dosyanın İLK sayfası güncel cetveldir.
// Dışarıdan kütüphane kullanmadan: zip (node:zlib) → OLE/CFB kabı → BIFF8 kayıtları → hücreler.
import { inflateRawSync } from 'node:zlib';

export type TariffLine = { code: string; isLeaf: boolean; heading: string; description: string; fullDesc: string; unit: string | null; duty: string | null };

type Entry = { name: Buffer; data: () => Buffer };
export function unzip(buf: Buffer): Entry[] {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('Zip dosyası okunamadı');
  const n = buf.readUInt16LE(e + 10); let p = buf.readUInt32LE(e + 16);
  const out: Entry[] = [];
  for (let i = 0; i < n; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('Zip dizini bozuk');
    const meth = buf.readUInt16LE(p + 10), cs = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), lo = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nl); p += 46 + nl + xl + cl;
    const ds = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28);
    const raw = buf.subarray(ds, ds + cs);
    out.push({ name, data: () => meth === 0 ? raw : meth === 8 ? inflateRawSync(raw) : (() => { throw new Error('Desteklenmeyen sıkıştırma'); })() });
  }
  return out;
}

const END = 0xfffffffa;
/** OLE (Compound File) kabından "Workbook" akışını çıkarır. */
export function cfbWorkbook(u: Buffer): Buffer {
  if (u.readUInt32LE(0) !== 0xe011cfd0) throw new Error('Eski Excel (.xls) dosyası değil');
  const ss = 1 << u.readUInt16LE(30), mss = 1 << u.readUInt16LE(32);
  const dir0 = u.readUInt32LE(48), cutoff = u.readUInt32LE(56), mini0 = u.readUInt32LE(60), nmini = u.readUInt32LE(64);
  const sec = (s: number) => 512 + s * ss;
  const difat: number[] = [];
  for (let i = 0; i < 109; i++) { const s = u.readUInt32LE(76 + i * 4); if (s < END) difat.push(s); }
  let d = u.readUInt32LE(68);
  while (d < END) { const o = sec(d); for (let i = 0; i < ss / 4 - 1; i++) { const s = u.readUInt32LE(o + i * 4); if (s < END) difat.push(s); } d = u.readUInt32LE(o + ss - 4); }
  const fat: number[] = [];
  for (const s of difat) { const o = sec(s); for (let i = 0; i < ss / 4; i++) fat.push(u.readUInt32LE(o + i * 4)); }
  const chain = (s: number, t: number[]) => { const r: number[] = []; while (s < END && r.length <= t.length) { r.push(s); s = t[s]; } return r; };
  const read = (s: number) => Buffer.concat(chain(s, fat).map(x => u.subarray(sec(x), sec(x) + ss)));
  const dir = read(dir0);
  let root: Buffer | null = null, minifat: number[] | null = null;
  for (let i = 0; i < dir.length / 128; i++) {
    const o = i * 128, nl = dir.readUInt16LE(o + 64), type = dir[o + 66];
    const name = dir.subarray(o, o + Math.max(0, nl - 2)).toString('utf16le');
    const start = dir.readUInt32LE(o + 116), size = dir.readUInt32LE(o + 120);
    if (type === 5) root = read(start);
    if (type === 2 && /^(workbook|book)$/i.test(name)) {
      if (size >= cutoff) return read(start).subarray(0, size);
      // küçük akış: mini sektörlerden oku
      if (!root) throw new Error('Excel kökü bulunamadı');
      if (!minifat) { const m = nmini ? read(mini0) : Buffer.alloc(0); minifat = []; for (let k = 0; k < m.length / 4; k++) minifat.push(m.readUInt32LE(k * 4)); }
      const r = root;
      return Buffer.concat(chain(start, minifat).map(x => r.subarray(x * mss, x * mss + mss))).subarray(0, size);
    }
  }
  throw new Error('Excel çalışma kitabı bulunamadı');
}

type Cells = Map<number, Map<number, string | number>>;
/** BIFF8 çalışma kitabındaki sayfaların hücrelerini döndürür (paylaşılan metin tablosu ve devam kayıtları dahil). */
export function biffSheets(w: Buffer): Cells[] {
  const recs: [number, Buffer][] = [];
  for (let p = 0; p + 4 <= w.length;) { const t = w.readUInt16LE(p), l = w.readUInt16LE(p + 2); recs.push([t, w.subarray(p + 4, p + 4 + l)]); p += 4 + l; }
  const sst: string[] = []; const sheets: Cells[] = []; let cells: Cells | null = null;
  const put = (r: number, c: number, v: string | number) => { if (!cells) return; let row = cells.get(r); if (!row) cells.set(r, row = new Map()); row.set(c, v); };
  for (let i = 0; i < recs.length; i++) {
    const [t, d] = recs[i];
    if (t === 0x809) { if (d.length >= 4 && d.readUInt16LE(2) === 0x10) { cells = new Map(); sheets.push(cells); } else cells = null; } // yalnızca çalışma sayfaları
    else if (t === 0xfc) {
      const parts = [d]; for (let j = i + 1; recs[j] && recs[j][0] === 0x3c; j++) parts.push(recs[j][1]);
      let pi = 0, o = 8, cur = parts[0]; const cnt = d.readUInt32LE(4);
      for (let s = 0; s < cnt; s++) {
        if (o >= cur.length) { pi++; cur = parts[pi]; o = 0; if (!cur) break; }
        let len = cur.readUInt16LE(o); o += 2; let fl = cur[o++]; let rt = 0, ext = 0;
        if (fl & 8) { rt = cur.readUInt16LE(o); o += 2; }
        if (fl & 4) { ext = cur.readUInt32LE(o); o += 4; }
        let str = '';
        while (len > 0) {
          if (o >= cur.length) { pi++; cur = parts[pi]; o = 0; fl = cur[o++]; }
          const w16 = fl & 1, n = Math.min(len, Math.floor((cur.length - o) / (w16 ? 2 : 1)));
          str += w16 ? cur.subarray(o, o + n * 2).toString('utf16le') : cur.subarray(o, o + n).toString('latin1');
          o += n * (w16 ? 2 : 1); len -= n;
        }
        sst.push(str);
        let skip = rt * 4 + ext;
        while (skip > 0) { if (o >= cur.length) { pi++; cur = parts[pi]; o = 0; } const a = Math.min(skip, cur.length - o); o += a; skip -= a; }
      }
    }
    else if (t === 0xfd && d.length >= 10) put(d.readUInt16LE(0), d.readUInt16LE(2), sst[d.readUInt32LE(6)] ?? '');
    else if (t === 0x203 && d.length >= 14) put(d.readUInt16LE(0), d.readUInt16LE(2), d.readDoubleLE(6));
    else if (t === 0x27e && d.length >= 10) {
      const v = d.readUInt32LE(6); let x: number;
      if (v & 2) x = (v | 0) >> 2; else { const b = Buffer.alloc(8); b.writeUInt32LE(v & 0xfffffffc, 4); x = b.readDoubleLE(0); }
      if (v & 1) x /= 100; put(d.readUInt16LE(0), d.readUInt16LE(2), x);
    }
    else if (t === 0x204 && d.length >= 9) { // LABEL (eski tip satır içi metin)
      const len = d.readUInt16LE(6), fl = d[8];
      put(d.readUInt16LE(0), d.readUInt16LE(2), fl & 1 ? d.subarray(9, 9 + len * 2).toString('utf16le') : d.subarray(9, 9 + len).toString('latin1'));
    }
  }
  return sheets;
}

const CODE12 = /^\d{4}\.\d{2}\.\d{2}\.\d{2}\.\d{2}$/;
const CODEANY = /^(\d{2}\.\d{2}|\d{4}(\.\d{2}){1,4})$/;
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Bir fasıl sayfasındaki satırları hiyerarşik tarife kayıtlarına çevirir. */
export function chapterLines(c: Cells): TariffLine[] {
  type Node = { level: number; text: string; parent: Node | null; code: string | null; unit: string | null; duty: string | null };
  const out: Node[] = []; let heading: Node | null = null; let stack: Node[] = []; let last: Node | null = null; let started = false;
  const rows = [...c.keys()].sort((a, b) => a - b);
  for (const r of rows) {
    const row = c.get(r)!;
    const code = clean(String(row.get(0) ?? ''));
    const raw = String(row.get(1) ?? '');
    const text = raw.replace(/\s+$/, '');
    if (!started) { if (CODEANY.test(code)) started = true; else continue; }
    if (/^\d{2}\.\d{2}$/.test(code)) {
      heading = { level: 0, text: clean(text), parent: null, code, unit: null, duty: null }; stack = [heading]; last = heading; out.push(heading); continue;
    }
    // Alt bölümü olmayan pozisyonlar "11.01" yerine "1101.00" biçiminde başlık olarak yazılır
    const code4 = code.replace(/\./g, '').slice(0, 4);
    if (CODEANY.test(code) && (!heading || heading.code!.replace(/\./g, '').slice(0, 4) !== code4)) {
      heading = { level: 0, text: clean(text), parent: null, code, unit: null, duty: null }; stack = [heading]; last = heading; out.push(heading); continue;
    }
    if (!heading) continue;
    const m = text.match(/^\s*((?:-\s*)+)/);
    if (!m && !CODEANY.test(code)) {
      // devam satırı: önceki tanımın sürmesi ("ele-" + "manları")
      const t = clean(text); if (t && last) last.text = /\p{L}-$/u.test(last.text) ? last.text.slice(0, -1) + t : clean(last.text + ' ' + t);
      if (last && !last.unit) { const u = clean(String(row.get(2) ?? '')); if (u && u !== '-') last.unit = u; }
      if (last && last.duty == null) { const dv = clean(String(row.get(3) ?? '')); if (dv) last.duty = dv; }
      continue;
    }
    const level = m ? (m[1].match(/-/g) || []).length : (stack.length ? stack[stack.length - 1].level + 1 : 1);
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
    const unit = row.get(2) == null ? null : clean(String(row.get(2))) || null;
    const dutyV = row.get(3); const duty = dutyV == null || clean(String(dutyV)) === '' ? null : clean(String(dutyV));
    const n: Node = { level, text: clean(m ? text.slice(m[0].length) : text), parent: stack[stack.length - 1] ?? heading, code: CODEANY.test(code) ? code : null, unit: unit === '-' ? null : unit, duty };
    stack.push(n); last = n; out.push(n);
  }
  const chainText = (n: Node) => { const a: string[] = []; for (let x: Node | null = n; x; x = x.parent) a.unshift(x.text.replace(/\s*[:;]\s*$/, '').trim()); return a.filter(Boolean).join(' › '); };
  return out.filter(n => n.code).map(n => {
    const h = (n.code!.replace(/\./g, '')).slice(0, 4);
    return { code: n.code!.replace(/\./g, ''), isLeaf: CODE12.test(n.code!), heading: h, description: n.text.replace(/\s*[:;]\s*$/, '').trim(), fullDesc: chainText(n), unit: n.unit, duty: n.duty };
  });
}

/** Zip'in tamamını okur: her fasıl dosyasının ilk sayfası. */
export function parseTariffZip(zip: Buffer): { lines: TariffLine[]; chapters: number } {
  const entries = unzip(zip).filter(e => /(^|\/)\d{2} fas.{1,3}l[^/]*\.xls$/i.test(e.name.toString('latin1')) && !/NOTLARI/i.test(e.name.toString('latin1')));
  if (!entries.length) throw new Error('Zip içinde fasıl dosyaları bulunamadı. Ticaret Bakanlığı sitesindeki “Dosya indir (excel formatı)” zip dosyasını yükleyin.');
  const map = new Map<string, TariffLine>();
  for (const e of entries) {
    const sheets = biffSheets(cfbWorkbook(e.data()));
    if (!sheets.length) continue;
    for (const l of chapterLines(sheets[0])) if (!map.has(l.code) || l.isLeaf) map.set(l.code, l);
  }
  return { lines: [...map.values()], chapters: entries.length };
}

export const dotted = (x: unknown) => { const c = String(x ?? '').replace(/\D/g, ''); return c.length === 12 ? c.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/, '$1.$2.$3.$4.$5') : c.length > 4 ? c.slice(0, 4) + '.' + c.slice(4).replace(/(\d{2})(?=\d)/g, '$1.') : c; };
