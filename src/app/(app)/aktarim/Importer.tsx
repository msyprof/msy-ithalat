'use client';
import { useState } from 'react';
import { DOC_TYPES } from '@/lib/domain';
import { uploadOne, sha256Hex } from '@/components/UploadButton';
import { createHistoric, logBatch } from './actions';

type F = { file: File; path: string; sha: string; type: string; on: boolean; st?: string; err?: string };
type G = { folder: string; files: F[]; mode: 'yeni' | 'mevcut'; supplier: string; title: string; year: number; target: string };
const EXT = /\.(pdf|jpe?g|png|webp|xlsx|xls|docx)$/i;
function guess(name: string): string {
  const n = name.toLowerCase();
  if (/proforma|\bpi\b|^pi[-_ ]/.test(n)) return 'PI';
  if (/commercial|\bci\b|^ci[-_ ]|invoice/.test(n)) return 'CI';
  if (/packing|\bpl\b|^pl[-_ ]/.test(n)) return 'PL';
  if (/bill.?of.?lading|\bb.?l\b|^bl[-_ ]/.test(n)) return 'BL';
  if (/declaration|\bdoc\b|uygunluk.?beyan/.test(n)) return 'UB';
  if (/\bce\b|certificate|attestation|sertifika/.test(n)) return 'CE';
  if (/test|report|rapor|emc|lvd|rohs/.test(n)) return 'TR';
  if (/etiket|label|\.(jpe?g|png|webp)$/.test(n)) return 'ET';
  if (/bakiye|balance/.test(n)) return 'BD';
  if (/dekont|swift|mt103|payment|kapora|deposit|odeme/.test(n)) return 'KD';
  if (/sigorta|insurance/.test(n)) return 'SG';
  if (/varis|arrival/.test(n)) return 'VI';
  if (/mense|origin|form.?a/.test(n)) return 'MS';
  if (/beyanname|declaration.?customs/.test(n)) return 'GB';
  if (/vergi|tax/.test(n)) return 'VD';
  return 'EK';
}

export default function Importer({ suppliers, files }: { suppliers: { id: string; short_name: string }[]; files: { file_no: string; title: string }[] }) {
  const [groups, setGroups] = useState<G[]>([]); const [root, setRoot] = useState(''); const [busy, setBusy] = useState(''); const [done, setDone] = useState<string>('');
  const pick = async (list: FileList | null) => {
    if (!list?.length) return; setDone('');
    const arr = [...list].filter(f => EXT.test(f.name) && f.size <= 25 * 1024 * 1024 && !f.name.startsWith('.'));
    const map = new Map<string, F[]>(); let i = 0;
    for (const f of arr) {
      setBusy(`Dosyalar okunuyor (yalnızca okuma): ${++i}/${arr.length}`);
      const path = (f as File & { webkitRelativePath: string }).webkitRelativePath || f.name;
      const parts = path.split('/'); const folder = parts.length > 2 ? parts.slice(0, -1).join('/') : parts[0];
      const sha = await sha256Hex(await f.arrayBuffer());
      map.set(folder, [...(map.get(folder) ?? []), { file: f, path, sha, type: guess(f.name), on: true }]);
    }
    setRoot(arr[0] ? ((arr[0] as File & { webkitRelativePath: string }).webkitRelativePath || '').split('/')[0] : '');
    setGroups([...map.entries()].map(([folder, fs]) => { const y = Number(folder.match(/20\d\d/)?.[0]) || new Date().getFullYear();
      return { folder, files: fs, mode: 'yeni', supplier: suppliers.find(s => folder.toLowerCase().includes(s.short_name.toLowerCase()))?.id ?? '', title: folder.split('/').pop()!.replace(/^\d{4}[-_. ]?\d{0,2}[-_. ]?/, '') || folder, year: y, target: '' }; }));
    setBusy(''); if (list.length !== arr.length) setDone(`${list.length - arr.length} dosya atlandı (desteklenmeyen tür, gizli dosya veya 25 MB üstü).`);
  };
  const upd = (gi: number, p: Partial<G>) => setGroups(g => g.map((x, i) => i === gi ? { ...x, ...p } : x));
  const updF = (gi: number, fi: number, p: Partial<F>) => setGroups(g => g.map((x, i) => i !== gi ? x : { ...x, files: x.files.map((y, j) => j === fi ? { ...y, ...p } : y) }));
  const run = async () => {
    let ok = 0, total = 0;
    for (const [gi, g] of groups.entries()) {
      const chosen = g.files.filter(f => f.on); if (!chosen.length) continue;
      let no = g.target;
      if (g.mode === 'yeni') {
        if (!g.supplier) { alert(`“${g.folder}” için tedarikçi seçin.`); return; }
        const r = await createHistoric(g.supplier, g.title, g.year);
        if ('error' in r && r.error) { alert(r.error); return; }
        no = (r as { file_no: string }).file_no; upd(gi, { mode: 'mevcut', target: no });
      } else if (!no) { alert(`“${g.folder}” için hedef dosyayı seçin.`); return; }
      for (const [fi, f] of g.files.entries()) {
        if (!f.on) continue; total++;
        try { await uploadOne(no, f.type, f.file, t => { setBusy(`${f.path}: ${t}`); updF(gi, fi, { st: t }); }, 'aktarim', f.path); ok++; updF(gi, fi, { st: '✓ Aktarıldı · parmak izi aynı', on: false }); }
        catch (e) { updF(gi, fi, { err: (e as Error).message, st: '' }); }
      }
    }
    await logBatch(root, total, ok);
    setBusy(''); setDone(`${ok}/${total} dosya aktarıldı. Bilgisayarınızdaki orijinal dosyalara dokunulmadı.`);
  };
  return (<div>
    <div className="dz"><p style={{ marginTop: 0 }}><b>Eski ithalat klasörünüzü seçin</b></p>
      <input type="file" multiple onChange={e => pick(e.target.files)} {...{ webkitdirectory: '', directory: '' }} aria-label="Klasör seç" />
      <p className="sml muted" style={{ marginBottom: 0 }}>Tarayıcı klasörü yalnızca okuyabilir; dosyaları silemez, taşıyamaz, değiştiremez. Her alt klasör bir ithalat dosyası olarak önerilir.</p></div>
    {busy && <div className="amsg o" style={{ maxWidth: 'none' }}>{busy}</div>}
    {done && <div className="amsg o" style={{ maxWidth: 'none' }}>{done}</div>}
    {groups.map((g, gi) => (<div className="card" key={g.folder} style={{ marginTop: 16 }}>
      <h2>📁 {g.folder} <span className="pill n">{g.files.length} dosya</span></h2>
      <div className="fl">
        <div className="seg">{(['yeni', 'mevcut'] as const).map(m => <button type="button" key={m} className={g.mode === m ? 'on' : ''} onClick={() => upd(gi, { mode: m })}>{m === 'yeni' ? 'Yeni (eski kayıt) dosya' : 'Var olan dosyaya ekle'}</button>)}</div>
        {g.mode === 'yeni' ? <>
          <select className="fi" value={g.supplier} onChange={e => upd(gi, { supplier: e.target.value })} aria-label="Tedarikçi"><option value="">Tedarikçi seçin</option>{suppliers.map(s => <option key={s.id} value={s.id}>{s.short_name}</option>)}</select>
          <input className="fi" value={g.title} onChange={e => upd(gi, { title: e.target.value })} aria-label="Konu" />
          <input className="fi" style={{ width: 90 }} type="number" value={g.year} onChange={e => upd(gi, { year: Number(e.target.value) })} aria-label="Yıl" /></>
          : <select className="fi" value={g.target} onChange={e => upd(gi, { target: e.target.value })} aria-label="Hedef dosya"><option value="">Dosya seçin</option>{files.map(f => <option key={f.file_no} value={f.file_no}>{f.file_no} · {f.title}</option>)}</select>}
      </div>
      <div className="scroll"><table className="t"><thead><tr><th></th><th>Dosya</th><th>Belge türü (tahmin)</th><th>Parmak izi</th><th>Durum</th></tr></thead><tbody>
        {g.files.map((f, fi) => <tr key={f.path}><td><input type="checkbox" checked={f.on} onChange={e => updF(gi, fi, { on: e.target.checked })} aria-label="Aktar" /></td><td className="sml" style={{ overflowWrap: 'anywhere' }}>{f.path.split('/').pop()}<div className="muted">{(f.file.size / 1024).toFixed(0)} KB</div></td>
          <td><select className="fi" value={f.type} onChange={e => updF(gi, fi, { type: e.target.value })} aria-label="Belge türü">{DOC_TYPES.map(t => <option key={t.code} value={t.code}>{t.label}</option>)}</select></td>
          <td className="sml" title={f.sha}>{f.sha.slice(0, 12)}…</td><td className="sml">{f.err ? <span style={{ color: 'var(--rk)' }}>{f.err}</span> : f.st ?? 'Hazır'}</td></tr>)}
      </tbody></table></div>
    </div>))}
    {groups.length > 0 && <div style={{ marginTop: 16 }}><button className="btn p" disabled={!!busy} onClick={run}>Seçili dosyaları aktar</button></div>}
  </div>);
}
