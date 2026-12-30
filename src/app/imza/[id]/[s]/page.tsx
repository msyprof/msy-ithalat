import { gelenler, openIstek } from '@/lib/imza';
import { sql } from '@/lib/db';
import { audit } from '@/lib/audit';
import { clientInfo } from '@/lib/request';
import { gecerliMod } from '@/lib/imza-hazirla';
import { lines } from '@/lib/beyan-alan';
import Yukle from './Yukle';
import Ac from './Ac';
export const maxDuration = 60; export const dynamic = 'force-dynamic';
export const metadata = { title: 'EU Declaration of Conformity – MSY Professional' };

export default async function Page({ params }: { params: Promise<{ id: string; s: string }> }) {
  const p = await params, i = await openIstek(p.id, p.s);
  if (!i) return (<main className="imz" lang="en"><header><b>MSY Professional</b></header><section className="card"><h1>This link is not valid</h1><p>It has expired or was cancelled. Please ask MSY for a new link.</p><p lang="zh">链接已过期或已取消，请联系MSY获取新链接。</p></section></main>);
  const got = await gelenler(i.id), yeni = (await gecerliMod(i)) === 'yeni', base = `/imza/${p.id}/${p.s}`;
  const done = i.gruplar.filter(g => got[g.key]?.length).length;
  async function acildi() { 'use server';
    const j = await openIstek(p.id, p.s); if (!j) return;
    const [r] = await sql`update imza_istekleri set opened_at = coalesce(opened_at, now()), open_count = open_count + 1 where id = ${j.id} returning open_count`;
    if (r?.open_count === 1) { const { ip, ua } = await clientInfo(); await audit('imza_linki_acildi', { ip, ua, detail: { dosya: j.file_no, istek: j.id } }); }
  }
  return (<main className="imz" lang="en"><Ac run={acildi} />
    <header><b>MSY Professional</b><span>{done} / {i.gruplar.length} received · 已收到</span></header>
    <h1>{yeni ? 'Please sign and return these declarations' : 'Please send the declarations you signed before shipment'}<small lang="zh">{yeni ? '请签署并回传以下符合性声明' : '请提供装船前已签署的符合性声明'}</small></h1>
    {yeni ? <ol className="card adim">
      <li><b>Download and check</b> every detail. If something is wrong, tell us before signing. <span lang="zh">下载并核对内容，如有错误请先告知我们。</span></li>
      <li><b>Sign and stamp.</b> Write the date on which you actually sign. <span lang="zh">签字、盖章，并填写实际签署日期。</span></li>
      <li><b>Upload</b> the scan or a clear photo. <span lang="zh">上传扫描件或清晰照片。</span></li>
    </ol> : <div className="card"><p>These goods have been invoiced or shipped, so we need the original declaration that already exists. If you did not sign one before shipment, please tell us. Do not make a new one with an old date.</p><p lang="zh">货物已开票或装船，因此我们需要当时已签署的原件。如装船前没有签署，请告诉我们，请勿补做并填写以前的日期。</p></div>}
    {yeni && i.gruplar.length > 1 && <p><a className="btn" href={`${base}/pdf`}>Download all in one PDF / 下载全部</a></p>}
    {i.gruplar.map((g, n) => { const docs = got[g.key] ?? []; return (<section className="card" key={g.key}>
      <div className="bas"><h2>{g.name}</h2>{docs.length ? <span className="pill ok">Received / 已收到</span> : <span className="pill w">Waiting / 待签署</span>}</div>
      <p>Models / 型号: <b>{g.models.join(', ')}</b></p>
      <details><summary>{yeni ? 'Legislation and standards in the document / 法规与标准' : 'What we expect in the document / 文件应包含'}</summary><ul>{[...lines(g.fields.directives), ...lines(g.fields.standards)].map((x, k) => <li key={k}>{x}</li>)}</ul></details>
      {docs.map(x => <p key={x.id} className="gel">✓ {x.name}</p>)}
      <div className="tus">{yeni && <a className="btn" href={`${base}/pdf?n=${n}`}>Download PDF / 下载</a>}<Yukle id={p.id} s={p.s} n={n} again={docs.length > 0} /></div>
    </section>); })}
    <footer>The manufacturer is responsible for the content of each declaration. Files are encrypted and seen only by MSY. <span lang="zh">声明内容由制造商负责。文件加密保存，仅MSY可见。</span></footer>
  </main>);
}
