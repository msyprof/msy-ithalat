'use client';
import { useEffect, useMemo, useRef, useState } from 'react';

type Field = { field: string; example: string; where: string; basis: string };
export type LabelData = { required: boolean; marks: string[]; fields: Field[]; notes: string };

const KEY = 'msy-etiket-ithalatci';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Uzun metni yaklaşık karakter genişliğine göre satırlara böler
const wrap = (s: string, max: number) => { const out: string[] = []; let line = ''; for (const w of s.split(/\s+/)) { if ((line + ' ' + w).trim().length > max) { if (line) out.push(line); line = w; } else line = (line + ' ' + w).trim(); } if (line) out.push(line); return out; };

/** Zorunlu bilgilerden örnek ürün etiketi çizer (SVG); PNG veya SVG olarak indirilebilir. Bu bir örnektir, baskı öncesi müşavir/denetim kuruluşuyla teyit edilmelidir. */
export default function LabelSample({ label, name, model, brand, code }: { label: LabelData; name: string; model: string; brand: string; code: string }) {
  const [imp, setImp] = useState({ unvan: 'MSY Professional', adres: '', tel: '', web: '' });
  useEffect(() => { try { const x = localStorage.getItem(KEY); if (x) setImp(o => ({ ...o, ...JSON.parse(x) })); } catch { /* tarayıcı saklamaya izin vermiyor */ } }, []);
  const save = (k: keyof typeof imp) => (e: React.ChangeEvent<HTMLInputElement>) => { const v = { ...imp, [k]: e.target.value }; setImp(v); try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* yok say */ } window.dispatchEvent(new CustomEvent('msy-ithalatci', { detail: v })); };
  const svgRef = useRef<SVGSVGElement>(null);
  const marks = label.marks.map(m => m.toUpperCase());
  const has = (re: RegExp) => marks.some(m => re.test(m));
  // Ürün üzerindeki alanlar (ithalatçı/üretici/model ayrıca çizilir)
  const rows = useMemo(() => label.fields
    .filter(f => !/ithalat|importer|üretici|imalatçı|manufacturer|marka|brand|^model|ürün adı|ürün tanımı/.test(f.field.toLocaleLowerCase('tr')) && !/kılavuz/.test(f.where.toLocaleLowerCase('tr')))
    .map(f => [f.field, f.example && !/^…|\.\.\.$/.test(f.example) ? f.example : '…'] as [string, string]).slice(0, 9), [label.fields]);
  const maker = label.fields.find(f => /üretici|imalatçı|manufacturer/.test(f.field.toLocaleLowerCase('tr')));
  const W = 600;
  let y = 0; const parts: string[] = [];
  const t = (x: number, yy: number, s: string, size = 13, weight = 400, fill = '#111', anchor = 'start') => parts.push(`<text x="${x}" y="${yy}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" font-family="Arial, Helvetica, sans-serif">${esc(s)}</text>`);
  // Başlık şeridi
  parts.push(`<rect x="0" y="0" width="${W}" height="64" fill="#111"/>`); parts.push(`<rect x="0" y="64" width="${W}" height="5" fill="#d0021b"/>`);
  t(20, 30, (brand || imp.unvan || '').toUpperCase(), 22, 800, '#fff'); t(20, 52, name.slice(0, 60), 13, 400, '#ddd');
  t(W - 20, 30, `Model: ${model || '…'}`, 16, 700, '#fff', 'end'); t(W - 20, 52, `GTİP ${code}`, 11, 400, '#aaa', 'end');
  y = 92;
  for (const [k, v] of rows) { for (const [i, ln] of wrap(`${v}`, 46).entries()) { if (i === 0) t(20, y, k, 12, 700, '#333'); t(230, y, ln, 12.5); y += 18; } y += 2; }
  y += 6; parts.push(`<line x1="20" y1="${y}" x2="${W - 20}" y2="${y}" stroke="#ccc"/>`); y += 20;
  if (maker) { t(20, y, 'Üretici:', 11.5, 700, '#333'); for (const ln of wrap(maker.example || '…', 70)) { t(110, y, ln, 11.5); y += 15; } y += 2; }
  t(20, y, 'İthalatçı:', 11.5, 700, '#333'); t(110, y, imp.unvan || '…', 11.5, 700); y += 15;
  for (const ln of wrap(imp.adres || 'Adres: …', 70)) { t(110, y, ln, 11.5); y += 15; }
  if (imp.tel || imp.web) { t(110, y, [imp.tel && `Tel: ${imp.tel}`, imp.web].filter(Boolean).join(' · '), 11.5); y += 15; }
  t(20, y + 4, "Menşei: Çin Halk Cumhuriyeti (Made in China)", 11.5, 400, '#333'); y += 22;
  // İşaretler
  const markY = y + 4; let mx = 20; const box = 62;
  const mark = (svg: string) => { parts.push(`<g transform="translate(${mx},${markY})">${svg}</g>`); mx += box + 14; };
  if (has(/^CE|CE /)) mark(`<rect width="${box}" height="${box}" fill="#fff" stroke="#bbb"/><text x="${box / 2}" y="${box / 2 + 15}" font-size="40" font-weight="400" text-anchor="middle" font-family="Arial">CE</text>`);
  if (has(/AEEE|WEEE|ÇÖP|COP|BIN/)) mark(`<rect width="${box}" height="${box}" fill="#fff" stroke="#bbb"/><g stroke="#111" stroke-width="2.4" fill="none"><path d="M19 18h24l-3 30H22z"/><path d="M16 18h30M26 18v-4h10v4"/><circle cx="24" cy="52" r="2.5" fill="#111"/><circle cx="38" cy="52" r="2.5" fill="#111"/><path d="M12 10l38 46M50 10L12 56"/></g><rect x="14" y="57" width="34" height="3" fill="#111"/>`);
  if (has(/LWA|SES|GÜRÜLTÜ|NOISE/)) { const lwa = label.fields.find(f => /LWA|ses gücü|gürültü/i.test(f.field + f.example)); const val = lwa?.example.match(/\d{2,3}/)?.[0] ?? '…'; mark(`<rect width="${box}" height="${box}" fill="#fff" stroke="#111" stroke-width="2"/><text x="${box / 2}" y="24" font-size="13" font-weight="700" text-anchor="middle" font-family="Arial">L</text><text x="${box / 2 + 10}" y="27" font-size="8" font-weight="700" text-anchor="middle" font-family="Arial">WA</text><text x="${box / 2}" y="48" font-size="16" font-weight="800" text-anchor="middle" font-family="Arial">${esc(val)} dB</text>`); }
  if (has(/^M$|METROLOJ|^M\d|M İŞARET/)) mark(`<rect width="${box}" height="${box}" fill="#fff" stroke="#111" stroke-width="2"/><text x="${box / 2}" y="40" font-size="30" font-weight="800" text-anchor="middle" font-family="Arial">M${String(new Date().getFullYear()).slice(2)}</text><text x="${box / 2}" y="56" font-size="9" text-anchor="middle" font-family="Arial">+ kuruluş no.</text>`);
  if (has(/PİL|PIL|BATARYA|BATTERY/)) mark(`<rect width="${box}" height="${box}" fill="#fff" stroke="#bbb"/><rect x="18" y="16" width="26" height="36" rx="3" fill="none" stroke="#111" stroke-width="2.4"/><rect x="26" y="11" width="10" height="5" fill="#111"/><text x="31" y="40" font-size="12" font-weight="700" text-anchor="middle" font-family="Arial">+ −</text>`);
  if (has(/GERİ|RECYCL|AMBALAJ/)) mark(`<rect width="${box}" height="${box}" fill="#fff" stroke="#bbb"/><g fill="none" stroke="#111" stroke-width="3"><path d="M31 12l10 17H21z"/><path d="M14 46l10-17M48 46H28M38 29l10 17"/></g><text x="31" y="58" font-size="8" text-anchor="middle" font-family="Arial">PAP 20</text>`);
  const H = (mx > 20 ? markY + box + 18 : y + 10);
  t(W - 20, H - 8, 'Örnek etikettir · baskı öncesi teyit edin', 9, 400, '#999', 'end');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#fff" stroke="#111" stroke-width="2"/>${parts.join('')}</svg>`;

  const file = `etiket-${(model || code).replace(/[^\w-]+/g, '_')}`;
  const dl = (href: string, name: string) => { const a = document.createElement('a'); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove(); };
  const png = () => { const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = W * 3; c.height = H * 3; const g = c.getContext('2d')!; g.scale(3, 3); g.drawImage(img, 0, 0); c.toBlob(b => { if (b) { const u = URL.createObjectURL(b); dl(u, file + '.png'); setTimeout(() => URL.revokeObjectURL(u), 2000); } }); }; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); };
  const svgDl = () => { const u = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })); dl(u, file + '.svg'); setTimeout(() => URL.revokeObjectURL(u), 2000); };

  return (<div style={{ marginTop: 10 }}>
    <div className="form-grid" style={{ marginBottom: 8 }}>
      <div><label htmlFor="lb-u">İthalatçı unvanı</label><input id="lb-u" className="fi" value={imp.unvan} onChange={save('unvan')} /></div>
      <div style={{ gridColumn: 'span 2' }}><label htmlFor="lb-a">İthalatçı adresi</label><input id="lb-a" className="fi" value={imp.adres} placeholder="Mahalle, cadde, no, ilçe / il" onChange={save('adres')} /></div>
      <div><label htmlFor="lb-t">Telefon</label><input id="lb-t" className="fi" value={imp.tel} onChange={save('tel')} /></div>
      <div><label htmlFor="lb-w">Web / e-posta</label><input id="lb-w" className="fi" value={imp.web} onChange={save('web')} /></div>
    </div>
    <div className="scroll" style={{ background: '#f3f3f3', padding: 10, borderRadius: 8 }}>
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: W, height: 'auto', display: 'block', margin: '0 auto' }} dangerouslySetInnerHTML={{ __html: svg.replace(/^<svg[^>]*>|<\/svg>$/g, '') }} />
    </div>
    <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
      <button type="button" className="btn sm k" onClick={png}>Etiketi indir (PNG)</button>
      <button type="button" className="btn sm" onClick={svgDl}>SVG indir (matbaa için)</button>
      <span className="sml muted" style={{ alignSelf: 'center' }}>İthalatçı bilgileri bu tarayıcıda hatırlanır. “…” olan yerleri ürün bilgisine göre doldurun.</span>
    </div>
  </div>);
}

/** Koli (dış ambalaj) etiketi örneği: çeki listesiyle aynı bilgiler + taşıma işaretleri. */
export function CartonSample({ label, name, model, brand }: { label: LabelData; name: string; model: string; brand: string }) {
  const [imp, setImp] = useState({ unvan: 'MSY Professional', adres: '', tel: '', web: '' });
  const [c, setC] = useState({ upc: '', gw: '', nw: '', dim: '', lot: '' });
  useEffect(() => { try { const x = localStorage.getItem(KEY); if (x) setImp(o => ({ ...o, ...JSON.parse(x) })); } catch { /* yok say */ }
    // Ürün etiketindeki ithalatçı bilgisi değişince koli etiketi de güncellenir
    const h = (e: Event) => setImp(o => ({ ...o, ...(e as CustomEvent).detail })); window.addEventListener('msy-ithalatci', h); return () => window.removeEventListener('msy-ithalatci', h); }, []);
  const setF = (k: keyof typeof c) => (e: React.ChangeEvent<HTMLInputElement>) => setC({ ...c, [k]: e.target.value });
  const marks = label.marks.map(m => m.toUpperCase()); const ce = marks.some(m => /^CE|CE /.test(m)); const weee = marks.some(m => /AEEE|WEEE|ÇÖP|BIN/.test(m));
  const W = 640; const parts: string[] = [];
  const t = (x: number, y: number, s: string, size = 14, weight = 400, anchor = 'start', fill = '#111') => parts.push(`<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" font-family="Arial, Helvetica, sans-serif">${esc(s)}</text>`);
  parts.push(`<rect x="0" y="0" width="${W}" height="56" fill="#111"/>`); t(20, 37, (brand || imp.unvan || '').toUpperCase(), 24, 800, 'start', '#fff'); t(W - 20, 37, `MODEL: ${model || '…'}`, 20, 800, 'end', '#fff');
  let y = 84; t(20, y, name.slice(0, 64), 15, 700); y += 30;
  const row = (a: string, b: string, a2: string, b2: string) => { t(20, y, a, 12, 700, 'start', '#444'); t(150, y, b, 15, 700); t(340, y, a2, 12, 700, 'start', '#444'); t(460, y, b2, 15, 700); y += 28; };
  row('KOLİ İÇİ / QTY', c.upc ? `${c.upc} adet / pcs` : '… adet / pcs', 'KOLİ NO / C/NO', '…… / ……');
  row('BRÜT / G.W.', c.gw ? `${c.gw} kg` : '… kg', 'NET / N.W.', c.nw ? `${c.nw} kg` : '… kg');
  row('ÖLÇÜ / MEAS.', c.dim ? `${c.dim} cm` : '… × … × … cm', 'PARTİ / LOT', c.lot || '…');
  parts.push(`<line x1="20" y1="${y - 8}" x2="${W - 20}" y2="${y - 8}" stroke="#ccc"/>`); y += 12;
  t(20, y, 'İthalatçı / Importer:', 12, 700, 'start', '#444'); t(170, y, imp.unvan || '…', 13, 700); y += 17;
  for (const ln of wrap(imp.adres || 'Adres: …', 64)) { t(170, y, ln, 12); y += 16; }
  t(20, y + 6, 'Menşei / Made in: Çin Halk Cumhuriyeti / CHINA', 13, 700); y += 30;
  // Taşıma işaretleri (ISO 780 benzeri sade çizimler) ve varsa CE / AEEE
  const by = y; let x = 20; const B = 56;
  const box = (inner: string, cap: string) => { parts.push(`<g transform="translate(${x},${by})"><rect width="${B}" height="${B}" fill="#fff" stroke="#111" stroke-width="1.6"/>${inner}</g>`); t(x + B / 2, by + B + 13, cap, 9, 400, 'middle', '#444'); x += B + 14; };
  box(`<g stroke="#111" stroke-width="3" fill="#111"><path d="M18 46V18M38 46V18" fill="none"/><path d="M10 22l8-12 8 12zM30 22l8-12 8 12z"/></g><rect x="10" y="47" width="36" height="3" fill="#111"/>`, 'Bu taraf yukarı');
  box(`<g fill="none" stroke="#111" stroke-width="2.6"><path d="M8 28a20 20 0 0 1 40 0z" fill="#111"/><path d="M28 28v16a5 5 0 0 1-10 0"/></g><g fill="#111"><circle cx="14" cy="10" r="2"/><circle cx="24" cy="6" r="2"/><circle cx="40" cy="9" r="2"/></g>`, 'Nemden koru');
  box(`<g fill="none" stroke="#111" stroke-width="2.6"><path d="M17 8h22l-2 16a9 9 0 0 1-18 0z"/><path d="M28 33v13M20 46h16"/><path d="M26 9l3 7-4 4 3 6"/></g>`, 'Kırılabilir');
  if (ce) box(`<text x="28" y="38" font-size="30" text-anchor="middle" font-family="Arial">CE</text>`, 'CE');
  if (weee) box(`<g stroke="#111" stroke-width="2.2" fill="none"><path d="M17 16h22l-3 26H20z"/><path d="M14 16h28M24 16v-4h8v4"/><path d="M10 8l36 42M46 8L10 50"/></g>`, 'Ayrı topla');
  box(`<g fill="none" stroke="#111" stroke-width="2.6"><path d="M28 10l10 17H18z"/><path d="M12 44l9-15M44 44H25M35 29l9 15"/></g><text x="28" y="54" font-size="8" text-anchor="middle" font-family="Arial">PAP 20</text>`, 'Geri kazanım');
  const H = by + B + 30;
  t(W - 20, H - 8, 'Örnek koli etiketidir · çeki listesiyle aynı olmalı', 9, 400, 'end', '#999');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#fff" stroke="#111" stroke-width="2"/>${parts.join('')}</svg>`;
  const file = `koli-etiketi-${(model || 'urun').replace(/[^\w-]+/g, '_')}`;
  const dl = (href: string, n: string) => { const a = document.createElement('a'); a.href = href; a.download = n; document.body.appendChild(a); a.click(); a.remove(); };
  const png = () => { const img = new Image(); img.onload = () => { const cv = document.createElement('canvas'); cv.width = W * 3; cv.height = H * 3; const g = cv.getContext('2d')!; g.scale(3, 3); g.drawImage(img, 0, 0); cv.toBlob(b => { if (b) { const u = URL.createObjectURL(b); dl(u, file + '.png'); setTimeout(() => URL.revokeObjectURL(u), 2000); } }); }; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); };
  const svgDl = () => { const u = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })); dl(u, file + '.svg'); setTimeout(() => URL.revokeObjectURL(u), 2000); };
  return (<div style={{ marginTop: 10 }}>
    <div className="form-grid" style={{ marginBottom: 8 }}>
      <div><label htmlFor="kl-u">Koli içi adet</label><input id="kl-u" className="fi" inputMode="numeric" value={c.upc} onChange={setF('upc')} /></div>
      <div><label htmlFor="kl-g">Brüt kg</label><input id="kl-g" className="fi" inputMode="decimal" value={c.gw} onChange={setF('gw')} /></div>
      <div><label htmlFor="kl-n">Net kg</label><input id="kl-n" className="fi" inputMode="decimal" value={c.nw} onChange={setF('nw')} /></div>
      <div><label htmlFor="kl-d">Koli ölçüsü (cm)</label><input id="kl-d" className="fi" placeholder="60×40×35" value={c.dim} onChange={setF('dim')} /></div>
      <div><label htmlFor="kl-l">Parti / lot no</label><input id="kl-l" className="fi" value={c.lot} onChange={setF('lot')} /></div>
    </div>
    <div className="scroll" style={{ background: '#f3f3f3', padding: 10, borderRadius: 8 }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: W, height: 'auto', display: 'block', margin: '0 auto' }} dangerouslySetInnerHTML={{ __html: svg.replace(/^<svg[^>]*>|<\/svg>$/g, '') }} />
    </div>
    <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
      <button type="button" className="btn sm k" onClick={png}>Koli etiketini indir (PNG)</button>
      <button type="button" className="btn sm" onClick={svgDl}>SVG indir (matbaa için)</button>
    </div>
  </div>);
}
