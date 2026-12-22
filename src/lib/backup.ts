import 'server-only';
import { sql } from './db';
// "Son yedeği indir": GitHub'da saklanan en son tam yedeği (veritabanı + belgeler, şifreli) bulur.
// GITHUB_TOKEN yalnızca bu depo için "Actions: okuma" izni olan ince ayarlı bir anahtardır; Netlify'da saklanır.
const repo = () => process.env.GITHUB_REPO || 'msyprof/msy-ithalat';
const gh = (path: string, init: RequestInit = {}) => fetch(`https://api.github.com/repos/${repo()}${path}`, {
  ...init,
  headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'msy-ithalat' },
  signal: AbortSignal.timeout(10_000),
});

// Yalnız yerel test ortamı (geliştirme e-posta kutusu açıkken): GitHub'a gitmeden örnek yedek listesi
const fake = () => process.env.YEDEK_TEST === '1' && process.env.MAIL_DEV === '1';
export const backupDownloadReady = () => fake() || !!process.env.GITHUB_TOKEN;

export type FullBackup = { id: number; createdAt: string; bytes: number };

export async function latestFullBackup(): Promise<FullBackup | null> {
  if (!backupDownloadReady()) return null;
  const r = await gh('/actions/artifacts?name=tam-yedek&per_page=10', { cache: 'no-store' });
  if (!r.ok) throw new Error(`GitHub yedek listesi alınamadı (${r.status})`);
  const j = await r.json() as { artifacts: { id: number; created_at: string; size_in_bytes: number; expired: boolean }[] };
  const a = j.artifacts.filter(x => !x.expired).sort((x, y) => y.created_at.localeCompare(x.created_at))[0];
  return a ? { id: a.id, createdAt: a.created_at, bytes: a.size_in_bytes } : null;
}

/** GitHub'ın verdiği, kısa süre geçerli indirme adresi. Dosya tarayıcıya doğrudan GitHub'dan iner. */
export async function fullBackupUrl(id: number): Promise<string> {
  const r = await gh(`/actions/artifacts/${id}/zip`, { redirect: 'manual' });
  const loc = r.headers.get('location');
  if (r.status !== 302 || !loc) throw new Error(`GitHub indirme adresi vermedi (${r.status})`);
  return loc;
}

export type BackupItem = { id: number; createdAt: string; bytes: number };
/** Saklanan tam yedekler (en yeni önce). */
export async function listFullBackups(): Promise<BackupItem[]> {
  if (fake()) return [{ id: 9002, createdAt: '2026-12-13T23:40:00Z', bytes: 48_500_000 }, { id: 9001, createdAt: '2026-12-06T23:41:00Z', bytes: 46_200_000 }];
  if (!backupDownloadReady()) return [];
  const r = await gh('/actions/artifacts?name=tam-yedek&per_page=30', { cache: 'no-store' });
  if (!r.ok) throw new Error(`GitHub yedek listesi alınamadı (${r.status})`);
  const j = await r.json() as { artifacts: { id: number; created_at: string; size_in_bytes: number; expired: boolean }[] };
  return j.artifacts.filter(x => !x.expired).sort((x, y) => y.created_at.localeCompare(x.created_at)).map(a => ({ id: a.id, createdAt: a.created_at, bytes: a.size_in_bytes }));
}

/** "Yedek işlemleri" iş akışını başlatır. GITHUB_TOKEN'da "Actions: okuma ve yazma" izni gerekir. */
export async function dispatchBackupJob(islem: 'deneme' | 'belge_tamamla' | 'geri_yukle', artifactId: number | null, rowId: number): Promise<string | null> {
  if (fake()) return null;
  const r = await gh('/actions/workflows/yedek-islem.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main', inputs: { islem, artifact_id: artifactId ? String(artifactId) : '', row_id: String(rowId) } }) });
  if (r.status === 204 || r.status === 200) return null;
  if (r.status === 403 || r.status === 401) return 'GitHub anahtarının (GITHUB_TOKEN) iş akışı başlatma izni yok. GitHub → Settings → Developer settings → Fine-grained tokens → bu anahtar → Permissions → “Actions”: Read and write yapın.';
  return `GitHub işlemi başlatmadı (${r.status}).`;
}

/** En son başarılı gece veritabanı yedeğinin zamanı (panel uyarısı için). Bilgi alınamazsa null. */
/** Son başarılı gece yedeğinin zamanı. GitHub'a en fazla saatte bir sorulur; cevap veritabanında saklanır (panel hızlı açılsın). */
export async function latestDbBackupAt(): Promise<string | null> {
  if (fake() || !process.env.GITHUB_TOKEN) return null;
  const [c] = await sql`select value, updated_at > now() - interval '1 hour' as fresh from app_settings where key = 'son_gece_yedegi'`;
  if (c?.fresh) return (c.value as { at: string | null }).at;
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 4000);
  try {
    const r = await gh('/actions/artifacts?name=veritabani-yedegi&per_page=5', { cache: 'no-store', signal: ac.signal });
    if (!r.ok) return (c?.value as { at: string | null } | undefined)?.at ?? null;
    const j = await r.json() as { artifacts: { created_at: string; expired: boolean }[] };
    const at = j.artifacts.filter(x => !x.expired).map(x => x.created_at).sort().pop() ?? null;
    await sql`insert into app_settings (key, value) values ('son_gece_yedegi', ${sql.json({ at })}) on conflict (key) do update set value = excluded.value, updated_at = now()`;
    return at;
  } catch { return (c?.value as { at: string | null } | undefined)?.at ?? null; } finally { clearTimeout(t); }
}
