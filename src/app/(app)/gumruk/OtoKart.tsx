import { sql } from '@/lib/db';
import ActionForm from '@/components/ActionForm';
import { listYearNote } from '@/lib/feasibility';
import { etki } from '@/lib/oto-mevzuat';
import { otoDene, otoKarar } from './oto-actions';

const AD: Record<string, string> = { ugd: 'TAREKS listesi', gozetim: 'Gözetim', rejim: 'Gümrük vergisi', igv: 'İlave gümrük vergisi', tgtc: 'Tarife cetveli', yonetmelik: 'Yönetmelik', deneme: 'Deneme okuması' };
const ST: Record<string, [string, string]> = { bekliyor: ['w', 'Sırada'], hazir: ['w', 'Gününü bekliyor'], onay: ['r', 'Onay bekliyor'], yuklendi: ['ok', 'Yüklendi'], reddedildi: ['n', 'Reddedildi'], hata: ['r', 'Yüklenemedi'] };
const d = (x: string | null) => x ? x.split('-').reverse().join('.') : '—';

/** Kendiliğinden güncellenen resmî listelerin durumu. */
export default async function OtoKart({ admin }: { admin: boolean }) {
  const rows = await sql`select id, kind, ref, title, source_url, published::text, effective::text, status, summary, case when status = 'onay' then data end as data from oto_yukleme order by (status = 'onay') desc, (status = 'hata') desc, updated_at desc limit 25`;
  const et = new Map<number, Awaited<ReturnType<typeof etki>>>(); for (const r of rows) if (r.status === 'onay') et.set(r.id, await etki(r as never).catch(() => null));
  const ugd = await sql`select split_part(id, '/', 2)::int as n, max(left(id, 4))::int as y, (array_agg(name order by left(id, 4)::int desc))[1] as name, (array_agg(id order by left(id, 4)::int desc))[1] as id from ugd_tebligler where id ~ '^[0-9]{4}/' group by 1 order by 1`;
  const regs = await sql`select name, rg, effective::text, ends::text, source_url, note from mevzuat order by konu, effective nulls first`;
  const [src] = await sql`select to_char(max(checked_at) at time zone 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI') as at from radar_sources where key = 'oto_rg'`;
  const note = await listYearNote().catch(() => null), ilgisiz = rows.filter(r => et.get(r.id)?.ilgisiz), ana = rows.filter(r => !et.get(r.id)?.ilgisiz), wait = ana.filter(r => r.status === 'onay').length, today = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
  const tablo = (L: typeof ana) => <div className="scroll"><table className="t"><thead><tr><th>Liste</th><th>Yayım / yürürlük</th><th>Sonuç</th></tr></thead><tbody>
      {L.map(r => <tr key={r.id}><td><b>{AD[r.kind]}{['ugd', 'gozetim', 'deneme'].includes(r.kind) ? ` ${r.ref}` : ''}</b><div className="sml">{/^https:/.test(r.source_url) ? <a href={r.source_url.split('#')[0]} target="_blank" rel="noopener noreferrer">{r.title}</a> : r.title}</div></td><td className="sml" style={{ whiteSpace: 'nowrap' }}>{d(r.published)}<br />{d(r.effective)}</td>
        <td>{et.get(r.id)?.ilgisiz ? <span className="pill n">Sizi ilgilendirmiyor</span> : <span className={`pill ${ST[r.status][0]}`}>{ST[r.status][1]}</span>}{r.summary && !et.get(r.id)?.ilgisiz && <div className="sml">{r.summary}</div>}
          {et.get(r.id) && <div className={'amsg ' + (et.get(r.id)!.risk ? 'e' : 'o')} style={{ maxWidth: 'none', margin: '6px 0 0' }}>{et.get(r.id)!.metin}</div>}
          {admin && r.status === 'onay' && <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>{et.get(r.id)?.onaylanabilir !== false && <ActionForm action={otoKarar} confirm={(et.get(r.id)?.risk ? et.get(r.id)!.metin + ' ' : '') + 'Yine de devreye girsin mi?'}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="karar" value="onay" /><button className={'btn sm' + (et.get(r.id)?.risk ? '' : ' p')}>Onayla ve yükle</button></ActionForm>}<ActionForm action={otoKarar}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="karar" value="red" /><button className="btn sm">Reddet</button></ActionForm></div>}</td></tr>)}
    </tbody></table></div>;
  return (<div className="card" style={{ marginBottom: 16 }} id="otomatik"><h2><span>Otomatik güncellenen listeler</span>{wait ? <span className="pill r">{wait} onay bekliyor</span> : <span className="pill ok">Açık</span>}</h2>
    <p className="sml muted" style={{ marginTop: -4 }}>Sistem her sabah 07:00’de Resmî Gazete’yi ve Ticaret Bakanlığı sayfalarını kontrol eder. Vergi tabloları, tarife cetveli, TAREKS ve gözetim listeleri ile aşağıdaki yönetmelikler yenilenince kendiliğinden yüklenir. Emin olunamayan liste devreye girmez, onayınızı bekler. Son kontrol: {src?.at ?? 'henüz yapılmadı'}.</p>
    {note && <div className="amsg w" style={{ maxWidth: 'none' }}>{note}</div>}
    {ana.length > 0 && tablo(ana)}
    {ilgisiz.length > 0 && <details style={{ marginTop: 10 }}><summary className="sml" style={{ cursor: 'pointer', fontWeight: 600 }}>Ürünlerinizi ilgilendirmeyen listeler ({ilgisiz.length})</summary><p className="sml muted">Bir şey yapmanız gerekmez. İleride bu listelere giren bir ürün kaydederseniz liste yukarıda yeniden görünür.</p>{tablo(ilgisiz)}</details>}
    <details style={{ marginTop: 10 }}><summary className="sml" style={{ cursor: 'pointer', fontWeight: 600 }}>İzlenen yönetmelikler ({regs.length})</summary><div className="scroll"><table className="t"><tbody>{regs.map((r, i) => <tr key={i}><td className="sml"><b>{r.source_url ? <a href={r.source_url} target="_blank" rel="noopener noreferrer">{r.name}</a> : r.name}</b>{r.rg ? ` · ${r.rg}` : ''}{r.note ? <div className="muted">{r.note}</div> : null}</td><td className="sml" style={{ whiteSpace: 'nowrap' }}>{r.ends && r.ends < today ? <span className="pill n">{d(r.ends)} bitti</span> : r.effective && r.effective > today ? <span className="pill w">{d(r.effective)} başlıyor</span> : r.ends ? <span className="pill w">{d(r.ends)} bitiyor</span> : <span className="pill ok">Yürürlükte</span>}</td></tr>)}</tbody></table></div></details>
    <details style={{ marginTop: 8 }}><summary className="sml" style={{ cursor: 'pointer', fontWeight: 600 }}>TAREKS listeleri ({ugd.length} tebliğ)</summary><div className="scroll"><table className="t"><tbody>{ugd.map(u => <tr key={u.n}><td className="sml"><b>ÜGD {u.id}</b> · {u.name}</td><td><span className={'pill ' + (u.y >= Number(today.slice(0, 4)) ? 'ok' : 'w')}>{u.y}</span></td></tr>)}</tbody></table></div>
      {admin && <ActionForm action={otoDene}><div className="fl" style={{ alignItems: 'flex-end', marginTop: 8 }}><div><label className="sml muted" htmlFor="oto-dene">Okuma doğruluğunu dene (listeyi değiştirmez, küçük bir yapay zekâ ücreti yazar)</label><select id="oto-dene" name="ref" className="fi" defaultValue={ugd.find(u => u.n === 15)?.id}>{ugd.map(u => <option key={u.n} value={u.id}>{u.id} · {String(u.name).slice(0, 60)}</option>)}</select></div><button className="btn">Dene</button></div></ActionForm>}</details>
  </div>);
}
