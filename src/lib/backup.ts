import 'server-only';
// "Son yedeği indir": GitHub'da saklanan en son tam yedeği (veritabanı + belgeler, şifreli) bulur.
// GITHUB_TOKEN yalnızca bu depo için "Actions: okuma" izni olan ince ayarlı bir anahtardır; Netlify'da saklanır.
const repo = () => process.env.GITHUB_REPO || 'msyprof/msy-ithalat';
const gh = (path: string, init: RequestInit = {}) => fetch(`https://api.github.com/repos/${repo()}${path}`, {
  ...init,
  headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'msy-ithalat' },
  signal: AbortSignal.timeout(10_000),
});

export const backupDownloadReady = () => !!process.env.GITHUB_TOKEN;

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
