import { unzip } from './tariff-parse';
export type Giris = { name: Buffer; data: () => Buffer };
export const rarMi = (b: Buffer) => b.subarray(0, 6).toString('latin1') === 'Rar!\x1a\x07';
/** ZIP veya RAR paketindeki dosyalar. Bakanlık 2027 cetvelini RAR olarak yayımladı. */
export async function arsivAc(buf: Buffer): Promise<Giris[]> {
  if (!rarMi(buf)) return unzip(buf);
  const [{ createExtractorFromData }, { UNRAR_WASM }] = await Promise.all([import('node-unrar-js'), import('./unrar-wasm')]);
  const ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  const ex = await createExtractorFromData({ wasmBinary: ab(Buffer.from(UNRAR_WASM, 'base64')), data: ab(buf) });
  const out: Giris[] = []; let top = 0;
  for (const f of ex.extract({ files: h => !h.flags.directory && h.unpSize < 20 * 1024 * 1024 }).files) {
    if (!f.extraction) continue; const d = Buffer.from(f.extraction); top += d.length; if (top > 200 * 1024 * 1024) throw new Error('Paket çok büyük');
    out.push({ name: Buffer.from(f.fileHeader.name.replace(/\\/g, '/'), 'utf8'), data: () => d });
  }
  if (!out.length) throw new Error('RAR dosyası açılamadı');
  return out;
}
