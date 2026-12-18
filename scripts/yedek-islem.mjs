// Yedek işlemleri (GitHub Actions'ta çalışır; sitedeki "Geri yükleme" sayfasından veya ayda bir otomatik başlatılır).
//   deneme        : seçilen yedeği canlıya DOKUNMADAN geçici bir veritabanına açar, programın güncel sürümünü üstüne kurar, kayıt sayılarını canlıyla karşılaştırır.
//   tatbikat      : aylık otomatik deneme (en son tam yedekle).
//   belge_tamamla : depoda eksik olan belge dosyalarını yedekten geri koyar (var olanların üzerine yazmaz).
//   geri_yukle    : canlı veritabanını seçilen yedeğe döndürür. Öncesinde iş akışı şu anki hâlin yedeğini ayrıca saklar.
// Ortam: ISLEM, ARTIFACT_ID (boşsa en son tam yedek), ROW_ID, GH_TOKEN, GITHUB_REPOSITORY, DATABASE_URL, DB_PASSWORD, BACKUP_KEY,
//        SUPABASE_URL, SUPABASE_SECRET_KEY, TEMP_DATABASE_URL (deneme/tatbikat için boş veritabanı), RUN_URL
import postgres from 'postgres';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const ISLEM = process.env.ISLEM;
if (!['deneme', 'tatbikat', 'belge_tamamla', 'geri_yukle'].includes(ISLEM)) { console.error('Geçersiz işlem:', ISLEM); process.exit(1); }
const withPw = (u) => { if (!u) return u; if (!process.env.DB_PASSWORD) return u; const x = new URL(u.replace(/\[YOUR-[A-Z-]*PASSWORD\]/, 'x')); x.password = encodeURIComponent(process.env.DB_PASSWORD.trim()); return x.toString(); };
const LIVE = withPw(process.env.DATABASE_URL?.trim());
const TEMP = process.env.TEMP_DATABASE_URL;
const repo = process.env.GITHUB_REPOSITORY, tok = process.env.GH_TOKEN;
const runUrl = process.env.RUN_URL || null;
let rowId = Number(process.env.ROW_ID) || null;
const live = postgres(LIVE, { max: 1, prepare: false, onnotice: () => {} });
const sh = (cmd, args, env = {}) => { const r = spawnSync(cmd, args, { stdio: 'inherit', env: { ...process.env, ...env } }); if (r.status !== 0) throw new Error(`${cmd} ${args[0] ?? ''} başarısız (kod ${r.status})`); };
const gh = (p, init = {}) => fetch(`https://api.github.com/repos/${repo}${p}`, { ...init, headers: { Authorization: `Bearer ${tok}`, Accept: 'application/vnd.github+json', 'User-Agent': 'msy-yedek' } });

const TABLES = [['users', 'Kullanıcı'], ['suppliers', 'Tedarikçi'], ['products', 'Ürün'], ['import_files', 'İthalat dosyası'], ['import_items', 'Ürün kalemi'],
  ['documents', 'Belge'], ['payments', 'Ödeme'], ['import_costs', 'Maliyet kaydı'], ['gtip_checks', 'GTİP sorgusu'], ['audit_log', 'İşlem kaydı']];
async function counts(db) { const o = {}; for (const [t] of TABLES) { try { const [r] = await db.unsafe(`select count(*)::int as n from msy.${t}${t === 'documents' ? ' where deleted_at is null' : ''}`); o[t] = r.n; } catch { o[t] = null; } } return o; }
async function mark(fields) { if (!rowId) return; await live`update msy.backup_runs set ${live(fields)} where id = ${rowId}`.catch(e => console.error('kayıt güncellenemedi', e.message)); }

let row = null;
try {
  if (rowId) { [row] = await live`select * from msy.backup_runs where id = ${rowId}`; if (!row || row.kind !== ISLEM) throw new Error('İşlem kaydı bulunamadı veya türü uyuşmuyor.'); }
  else { [row] = await live`insert into msy.backup_runs (kind, status, requested_email) values (${ISLEM}, 'calisiyor', ${ISLEM === 'tatbikat' ? 'otomatik (aylık)' : 'GitHub üzerinden elle'}) returning *`; rowId = row.id; }
  await mark({ status: 'calisiyor', gh_run_url: runUrl });

  // 1) Yedeği indir (GitHub'da saklanan tam yedek: veritabanı + belgeler, şifreli)
  let artId = Number(process.env.ARTIFACT_ID) || row.artifact_id || null; let artDate = row.artifact_date;
  if (!artId && !process.env.YEDEK_ZIP) {
    const j = await (await gh('/actions/artifacts?name=tam-yedek&per_page=20')).json();
    const a = (j.artifacts ?? []).filter(x => !x.expired).sort((x, y) => y.created_at.localeCompare(x.created_at))[0];
    if (!a) throw new Error('İndirilebilir tam yedek bulunamadı.');
    artId = a.id; artDate = a.created_at;
  }
  await mark({ artifact_id: artId, artifact_date: artDate });
  mkdirSync('yedek-ac', { recursive: true });
  if (process.env.YEDEK_ZIP) writeFileSync('yedek.zip', readFileSync(process.env.YEDEK_ZIP));   // yalnız yerel test
  else { const zr = await gh(`/actions/artifacts/${artId}/zip`); if (!zr.ok) throw new Error(`Yedek indirilemedi (${zr.status}).`); writeFileSync('yedek.zip', Buffer.from(await zr.arrayBuffer())); }
  sh('unzip', ['-q', '-o', 'yedek.zip', '-d', 'yedek-ac']);
  const dbFile = readdirSync('yedek-ac/veritabani').filter(f => f.endsWith('.enc')).map(f => join('yedek-ac/veritabani', f))[0];
  if (!dbFile) throw new Error('Yedekte veritabanı dosyası yok.');
  const fileList = existsSync('yedek-ac/belgeler/liste.json') ? JSON.parse(readFileSync('yedek-ac/belgeler/liste.json', 'utf8')).dosyalar ?? [] : [];

  if (ISLEM === 'deneme' || ISLEM === 'tatbikat') {
    // 2) Boş geçici veritabanına aç, programın güncel sürümünü (göçleri) üstüne kur, sayıları karşılaştır
    sh('node', ['scripts/restore.mjs', dbFile], { RESTORE_DATABASE_URL: TEMP, DATABASE_URL: '' });
    sh('node', ['scripts/migrate.mjs'], { DATABASE_URL: TEMP, DB_PASSWORD: '', APP_DB_PASSWORD: 'gecici-tatbikat-' + Date.now() });
    const tmp = postgres(TEMP, { max: 1, onnotice: () => {} });
    const yedek = await counts(tmp); const canli = await counts(live);
    const keys = await tmp`select storage_key from msy.documents where storage_key is not null`; await tmp.end();
    const inBackup = new Set(fileList.filter(f => !f.skipped).map(f => f.key));
    const missing = keys.filter(k => !inBackup.has(k.storage_key)).length;
    const result = { tablolar: TABLES.map(([t, ad]) => ({ t, ad, yedek: yedek[t], canli: canli[t] })), belge_dosyasi: inBackup.size, belge_kaydi: keys.length, eksik_dosya: missing, program_kuruldu: true };
    await mark({ status: missing ? 'hata' : 'bitti', result: live.json(result), finished_at: new Date(), message: missing ? `${missing} belgenin dosyası yedekte yok.` : 'Yedek açıldı, program güncel sürümüyle üstüne kuruldu, belgelerin tamamı yedekte.' });
  } else if (ISLEM === 'belge_tamamla') {
    const r = spawnSync('node', ['scripts/restore-files.mjs', 'yedek-ac/belgeler'], { encoding: 'utf8', env: process.env });
    process.stdout.write(r.stdout ?? ''); process.stderr.write(r.stderr ?? '');
    const m = (r.stdout ?? '').match(/(\d+) dosya geri yüklendi, (\d+) dosya zaten depoda, (\d+) hata/);
    await mark({ status: r.status === 0 ? 'bitti' : 'hata', finished_at: new Date(), result: live.json(m ? { yuklenen: +m[1], mevcut: +m[2], hata: +m[3] } : {}), message: m ? `${m[1]} eksik dosya geri kondu, ${m[2]} dosya zaten yerindeydi.` : 'Belge geri yükleme tamamlanamadı.' });
  } else {
    // GERİ YÜKLE: canlı veritabanı yedekteki hâline döner (öncesindeki hâl iş akışında ayrıca yedeklendi)
    const before = await counts(live);
    const keep = { ...row };
    await live.unsafe('drop schema msy cascade');
    sh('node', ['scripts/restore.mjs', dbFile, '--canliya-yukle-onayliyorum'], { RESTORE_DATABASE_URL: LIVE });
    sh('node', ['scripts/migrate.mjs']);
    const after = await counts(live);
    const rf = spawnSync('node', ['scripts/restore-files.mjs', 'yedek-ac/belgeler'], { encoding: 'utf8', env: process.env }); process.stdout.write(rf.stdout ?? '');
    const result = { tablolar: TABLES.map(([t, ad]) => ({ t, ad, once: before[t], sonra: after[t] })), belgeler: (rf.stdout ?? '').trim().split('\n').pop() };
    // İşlem kaydı ve işlem geçmişi yedekteki hâline döndüğü için bu geri yüklemeyi yeniden yaz
    const [n] = await live`insert into msy.backup_runs (kind, artifact_id, artifact_date, status, result, message, requested_by, requested_email, gh_run_url, created_at, finished_at)
      values ('geri_yukle', ${artId}, ${artDate}, 'bitti', ${live.json(result)}, ${'Veritabanı yedeğe döndürüldü. Önceki hâlin yedeği iş akışında “geri-yukleme-oncesi” adıyla 90 gün saklanıyor.'}, ${keep.requested_by && (await live`select 1 from msy.users where id = ${keep.requested_by}`).length ? keep.requested_by : null}, ${keep.requested_email}, ${runUrl}, ${keep.created_at}, now()) returning id`;
    await live`insert into msy.audit_log (action, user_email, detail) values ('yedekten_geri_yuklendi', ${keep.requested_email}, ${live.json({ yedek_tarihi: artDate, kayit: n.id, is: runUrl })})`;
    rowId = null;
  }
  console.log('✓ İşlem tamamlandı:', ISLEM);
} catch (e) {
  console.error('HATA:', e.message);
  await mark({ status: 'hata', message: String(e.message).slice(0, 500), finished_at: new Date() });
  process.exitCode = 1;
} finally { await live.end({ timeout: 5 }); }
