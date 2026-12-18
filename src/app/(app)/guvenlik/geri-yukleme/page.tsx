import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { listFullBackups, backupDownloadReady, type BackupItem } from '@/lib/backup';
import { PageHead } from '@/components/ui';
import RestorePanel from './RestorePanel';
import { KEYS } from '@/lib/recovery';


export default async function Page({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const me = await requireUser('guvenlik'); if (me.role !== 'yonetici') redirect('/guvenlik');
  const sp = await searchParams;
  let backups: BackupItem[] = []; let listErr = '';
  try { backups = await listFullBackups(); } catch (e) { listErr = (e as Error).message; }
  const runs = await sql`select id, kind, artifact_date, status, result, message, requested_email, gh_run_url, created_at, finished_at from backup_runs order by created_at desc limit 20`;
  const [kc] = await sql`select value from app_settings where key = 'anahtar_kontrol'`;
  const lastDrill = runs.find(r => r.kind === 'tatbikat' || r.kind === 'deneme');
  return (<>
    <PageHead title="Geri yükleme ve kurtarma" sub="Yedekleri deneyin, eksik belgeleri tamamlayın, gerekirse veritabanını bir yedeğe döndürün. Yalnız yönetici görür.">
      <Link className="btn" href="/guvenlik">← Güvenlik ve yedek</Link></PageHead>
    {!backupDownloadReady() ? <div className="card"><p>GitHub bağlantısı (GITHUB_TOKEN) ayarlı değil.</p></div> :
      <RestorePanel backups={backups.map(b => ({ ...b }))} listErr={listErr} sel={Number(sp.s) || backups[0]?.id || 0}
        runs={runs.map(r => ({ ...r, artifact_date: r.artifact_date ? new Date(r.artifact_date).toISOString() : null, created_at: new Date(r.created_at).toISOString(), finished_at: r.finished_at ? new Date(r.finished_at).toISOString() : null })) as never}
        lastDrill={lastDrill ? { status: lastDrill.status as string, at: new Date(lastDrill.finished_at ?? lastDrill.created_at).toISOString(), message: lastDrill.message as string | null } : null}
        keys={KEYS} checked={(kc?.value as { keys?: string[]; at?: string; by?: string }) ?? null} />}
  </>);
}
