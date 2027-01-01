// Resmî tablo zip'lerini okuyup yeni sürüm olarak etkinleştirir. Elle yükleme ve otomatik güncelleme aynı kodu kullanır.
import { createHash } from 'node:crypto';
import { sql } from './db';
import { parseDutyZip } from './duty-parse';
import { dotted, parseTariff } from './tariff-parse';
import { arsivAc } from './arsiv';
import { recheckProducts } from './gtip';

const SRC = { rejim: 'Ticaret Bakanlığı · İthalat Rejimi Kararı (3350) ekli listeler, konsolide', igv: 'Ticaret Bakanlığı · İthalatta İlave Gümrük Vergisi Kararı (3351) ekli tablolar, konsolide' } as const;
export const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex');

export async function loadDuty(body: Buffer, kind: 'rejim' | 'igv', name: string, userId: string | null, minRatio = 0) {
  let p; try { p = await parseDutyZip(body, kind); } catch (e) { throw new Error('Zip okunamadı: ' + (e as Error).message); }
  const min = kind === 'rejim' ? 5000 : 500;
  if (p.rows.length < min) throw new Error(`Dosyada yalnızca ${p.rows.length} oran bulundu. ${kind === 'rejim' ? 'İthalat Rejimi “Ekler için tıklayınız” zip dosyasını' : 'İGV “Ek-1, Ek-2 ve Ek-3” zip dosyasını'} yüklediğinizden emin olun.`);
  const [old] = await sql`select row_count from duty_sets where kind = ${kind} and is_active`;
  if (minRatio && old && p.rows.length < old.row_count * minRatio) throw new Error(`Yeni dosyada ${p.rows.length} oran var, eskisinde ${old.row_count}. Dosya eksik olabilir; otomatik yüklenmedi.`);
  // Sütun kayması koruması: yıldan yıla oranların çoğu aynı kalır; yarısından fazlası değişmişse dosya yanlış sütundan okunmuş olabilir
  const eski = new Map((await sql`select r.code, r.rate_text from duty_rates r join duty_sets s on s.id = r.set_id where s.kind = ${kind} and s.is_active`).map(r => [r.code as string, String(r.rate_text)]));
  const ortak = p.rows.filter(r => eski.has(r.code)), degisen = ortak.filter(r => eski.get(r.code) !== r.text.slice(0, 200)).length;
  if (ortak.length > 300 && degisen > ortak.length * 0.5) throw new Error(`Yeni dosyada ${ortak.length} ortak kodun ${degisen} tanesinin oranı farklı. Tablo düzeni değişmiş olabilir; yanlış oran girmemesi için yüklenmedi.`);
  await sql.begin(async t => {
    const [s] = await t`insert into duty_sets ${t({ kind, name, source: SRC[kind], file_sha256: sha256(body), row_count: p.rows.length, loaded_by: userId })} returning id`;
    const rows = p.rows.map(r => ({ set_id: s.id, code: r.code, rate_text: r.text.slice(0, 200), rate_pct: r.pct, list_name: r.list }));
    for (let i = 0; i < rows.length; i += 2000) await t`insert into duty_rates ${t(rows.slice(i, i + 2000))}`;
    await t`update duty_sets set is_active = (id = ${s.id}) where kind = ${kind}`;
  });
  return { rows: p.rows.length, files: p.files };
}

export async function loadTariff(body: Buffer, name: string, userId: string | null, minRatio = 0) {
  const parsed = parseTariff(await arsivAc(body));
  const leaf = parsed.lines.filter(l => l.isLeaf).length;
  if (leaf < 1000) throw new Error(`Dosyada yalnızca ${leaf} GTİP bulundu; tam cetvel değil gibi görünüyor.`);
  const [old] = await sql`select leaf_count from tariff_versions where is_active order by id desc limit 1`;
  if (minRatio && old && leaf < old.leaf_count * minRatio) throw new Error(`Yeni cetvelde ${leaf} GTİP var, eskisinde ${old.leaf_count}. Dosya eksik olabilir; otomatik yüklenmedi.`);
  const vid = await sql.begin(async t => {
    const [v] = await t`insert into tariff_versions ${t({ name, source: 'Ticaret Bakanlığı · İstatistik Pozisyonlarına Bölünmüş Türk Gümrük Tarife Cetveli', file_sha256: sha256(body), line_count: parsed.lines.length, leaf_count: leaf, loaded_by: userId })} returning id`;
    const rows = parsed.lines.map(l => ({ version_id: v.id, code: l.code, is_leaf: l.isLeaf, heading: l.heading, description: l.description.slice(0, 1000), full_desc: l.fullDesc.slice(0, 3000), unit: l.unit, duty: l.duty }));
    for (let i = 0; i < rows.length; i += 2000) await t`insert into tariff_lines ${t(rows.slice(i, i + 2000))}`;
    await t`update tariff_versions set is_active = (id = ${v.id})`;
    return v.id as number;
  });
  const re = await recheckProducts(vid);
  // Eski cetvelle okunurken kodu tanınmayan yeni listeler, yeni cetvelle bir kez daha okunur (yüklü liste o sırada yerinde kalır)
  const yeniden = (await sql`update oto_yukleme set status = 'bekliyor', tries = 0, updated_at = now(), summary = 'Yeni tarife cetveli yüklendi; liste yeniden okunacak.'
    where published > current_date - 120 and ((kind in ('ugd', 'gozetim') and status = 'onay') or (kind = 'ugd' and status = 'yuklendi' and jsonb_array_length(coalesce(data->'invalid', '[]'::jsonb)) > 0)) returning id`).length;
  const kapanan = (await sql`select p.model, a.code, a.detail from tariff_alerts a join products p on p.id = a.product_id where a.version_id = ${vid} and a.kind = 'kod_yok' and a.resolved_at is null order by p.model`)
    .map(r => `${r.model} (${dotted(r.code)}${r.detail?.candidates?.length ? ` → olası: ${r.detail.candidates.map((c: { code: string }) => dotted(c.code)).join(', ')}` : ''})`);
  return { leaf, chapters: parsed.chapters, checked: re.checked, alerts: re.alerts, yeniden, kapanan };
}
