import 'server-only';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

type Mail = { to: string; subject: string; text: string; html: string };

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export function layout(title: string, bodyHtml: string) {
  return `<!doctype html><html lang="tr"><body style="margin:0;background:#eceef1;font-family:Arial,Helvetica,sans-serif;color:#16181b">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 12px">
<table width="520" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border-radius:8px;overflow:hidden">
<tr><td style="background:#0f1012;padding:16px 24px;color:#fff;font-weight:bold;font-size:16px"><span style="background:#d0101a;padding:3px 8px;border-radius:3px">MSY</span>&nbsp; İthalat Yönetim Sistemi</td></tr>
<tr><td style="padding:24px"><h1 style="font-size:20px;margin:0 0 14px">${esc(title)}</h1>${bodyHtml}</td></tr>
<tr><td style="padding:14px 24px;background:#f6f7f9;font-size:12px;color:#5b6169">Bu e-posta otomatik gönderilmiştir. Bu işlemi siz yapmadıysanız şifrenizi hemen değiştirin.</td></tr>
</table></td></tr></table></body></html>`;
}
export { esc };

export async function sendMail(m: Mail): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  if (key) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.MAIL_FROM || 'MSY İthalat <onboarding@resend.dev>', to: [m.to], subject: m.subject, text: m.text, html: m.html }),
    });
    if (!r.ok) throw new Error(`E-posta gönderilemedi (${r.status})`);
    return;
  }
  if (process.env.MAIL_DEV === '1') {
    const dir = join(process.cwd(), '.dev-mailbox');
    await mkdir(dir, { recursive: true });
    const f = join(dir, `${Date.now()}-${Math.random().toString(36).slice(2, 7)}.json`);
    await writeFile(f, JSON.stringify(m, null, 2));
    console.log(`[geliştirme e-postası] ${m.to} · ${m.subject}`);
    return;
  }
  throw new Error('E-posta servisi ayarlı değil (RESEND_API_KEY)');
}
