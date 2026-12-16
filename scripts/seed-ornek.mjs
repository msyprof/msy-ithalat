// YALNIZCA GELİŞTİRME/TEST: sisteme uydurma örnek tedarikçi, ürün ve ithalat dosyaları ekler.
// Gerçek verinin olduğu veritabanında çalışmaz (dosya varsa durur).
import postgres from 'postgres';
let url = process.env.DATABASE_URL?.trim(); if (!url) { console.error('DATABASE_URL gerekli'); process.exit(1); }
if (process.env.DB_PASSWORD) { const u = new URL(url.replace(/\[YOUR-[A-Z-]*PASSWORD\]/, 'x')); u.password = encodeURIComponent(process.env.DB_PASSWORD.trim()); url = u.toString(); }
const sql = postgres(url, { ssl: /localhost|127\.0\.0\.1/.test(url) ? false : 'require', max: 1, prepare: false, onnotice: () => {} });
try {
  const [{ n }] = await sql`select count(*)::int as n from msy.import_files`;
  if (n > 0) { console.error('Veritabanında zaten ithalat dosyası var; örnek veri eklenmedi.'); process.exit(1); }
  const S = [
    ['Hengtai Power Tools Co., Ltd.', 'Hengtai', 'Yongkang, Zhejiang', 'Lily Chen', 'sales@hengtai.example', 'Akülü matkap, vidalama, somun sıkma, aksesuar'],
    ['Greenfield Garden Machinery Co., Ltd.', 'Greenfield', 'Jinhua, Zhejiang', 'Kevin Zhou', 'export@greenfield.example', 'Budama makası, çit budama, tırpan'],
    ['Dongfang Saw & Hardware Co., Ltd.', 'Dongfang', 'Ningbo, Zhejiang', 'Amy Wang', 'amy@dongfang.example', 'Zincirli testere, taşlama, hırdavat'],
  ];
  const sid = {};
  for (const [name, short_name, city, contact_name, email, product_groups] of S) {
    const [r] = await sql`insert into msy.suppliers ${sql({ name, short_name, city, contact_name, email, product_groups, bank_info: 'ÖRNEK BANKA · USD hesap ****' + Math.floor(1000 + Math.random() * 8999), notes: 'Örnek kayıt' })} returning id`;
    sid[short_name] = r.id;
  }
  const P = [
    ['Hengtai', 'MSY-CD20-BL', '20V kömürsüz akülü matkap', '8467.21.10.00.00', 2.85, 6], ['Hengtai', 'MSY-IW20', '20V darbeli somun sıkma', '8467.29.51.00.00', 2.2, 6], ['Hengtai', 'MSY-BS100', '100 parça uç seti', '8207.50.30.00.00', 1.1, 20],
    ['Greenfield', 'MSY-PS21', '21V akülü budama makası', '8467.29.85.00.00', 2.6, 6], ['Greenfield', 'MSY-HT18', '18V akülü çit budama', '8467.29.85.00.00', 3.4, 4], ['Greenfield', 'MSY-BC52', '52 cc benzinli tırpan', '8467.89.00.00.00', 9.5, 1],
    ['Dongfang', 'MSY-AG20-BL', '20V kömürsüz avuç taşlama', '8467.29.51.00.00', 2.3, 6], ['Dongfang', 'MSY-BAT40', '20V 4,0 Ah Li-ion akü', '8507.60.00.00.19', 0.7, 10], ['Dongfang', 'MSY-CS45', '45 cc benzinli zincirli testere', '8467.81.00.00.00', 8.9, 1], ['Dongfang', 'MSY-CS12E', '12" akülü zincirli testere', '8467.22.30.00.00', 4.1, 2],
  ];
  for (const [s, model, description, gtip, w, c] of P) await sql`insert into msy.products ${sql({ supplier_id: sid[s], model, description, gtip, unit_weight_kg: w, units_per_carton: c })}`;
  const today = new Date(); const d = n => { const x = new Date(today); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  const F = [
    ['IMP-2026-010', 'Greenfield', 'Benzinli tırpan', 6, '1×20GP', 'TCLU5520418', 'Shanghai', 'Mersin', -280, -210, -170, 6, 'Örn. 26-IM-001954', 'Yeşil hat', [['MSY-BC52', 700, 46]], true],
    ['IMP-2026-011', 'Hengtai', 'Somun sıkma ve aksesuar', 6, '1×40HC', 'CSQU3054383', 'Ningbo', 'Mersin', -200, -125, -82, 6, 'Örn. 26-IM-003377', 'Yeşil hat', [['MSY-IW20', 800, 29], ['MSY-BS100', 3000, 4.2]], true],
    ['IMP-2026-012', 'Dongfang', 'Zincirli testere', 5, 'LCL (parsiyel)', null, 'Ningbo', 'Ambarlı', -150, -72, -26, 4, null, 'Sarı hat', [['MSY-CS45', 600, 58], ['MSY-CS12E', 400, 34]], false],
    ['IMP-2026-013', 'Greenfield', 'Akülü budama makası', 4, '1×20GP', null, 'Shanghai', 'Mersin', -128, -47, -4, 1, null, null, [['MSY-PS21', 1500, 38]], false],
    ['IMP-2026-014', 'Hengtai', 'Akülü matkap ve vidalama', 3, '1×40HC', null, 'Ningbo', 'Mersin', -89, -18, 21, 0, null, null, [['MSY-CD20-BL', 2400, 16]], false],
    ['IMP-2026-015', 'Dongfang', 'Akülü avuç taşlama + akü', 1, '1×40HC', null, 'Ningbo', 'Mersin', -41, 12, 51, 0, null, null, [['MSY-AG20-BL', 1800, 21], ['MSY-BAT40', 1800, 13.5]], false],
    ['IMP-2026-016', 'Greenfield', 'Akülü çit budama makinesi', 0, '1×20GP', null, 'Ningbo', 'Mersin', -6, 56, 94, 0, null, null, [['MSY-HT18', 1200, 24.5]], false],
  ];
  for (const [file_no, s, title, status, container_type, container_no, pol, pod, piD, etdD, etaD, cs, decl, line, items, final] of F) {
    const [f] = await sql`insert into msy.import_files ${sql({ file_no, supplier_id: sid[s], title, status, container_type, container_no, pol, pod, incoterm: 'FOB', pi_no: 'PI-' + file_no.slice(-3), pi_date: d(piD), etd: d(etdD), eta: d(etaD), customs_stage: cs, customs_decl_no: decl, customs_line: line, notes: 'Örnek kayıt' })} returning id`;
    let total = 0;
    for (const [k, [model, qty, unit_price]] of items.entries()) { const p = P.find(x => x[1] === model); total += qty * unit_price;
      await sql`insert into msy.import_items ${sql({ file_id: f.id, model, description: p[2], qty, unit_price, gtip: p[3], unit_weight_kg: p[4], sort: k })}`; }
    const dep = Math.round(total * 30) / 100;
    await sql`insert into msy.payments ${sql({ file_id: f.id, kind: 'kapora', amount: dep, due_date: d(piD + 5), paid_at: status >= 1 ? d(piD + 4) : null, bank_ref: status >= 1 ? 'ÖRNEK-' + file_no.slice(-3) + 'K' : null })}`;
    await sql`insert into msy.payments ${sql({ file_id: f.id, kind: 'bakiye', amount: Math.round((total - dep) * 100) / 100, due_date: d(etdD - 7), paid_at: status >= 3 ? d(etdD - 8) : null, bank_ref: status >= 3 ? 'ÖRNEK-' + file_no.slice(-3) + 'B' : null })}`;
    const big = container_type.includes('40');
    const L = (cat, desc, amount, cur) => ({ cat, desc, amount, cur, include: true });
    const lines = [L('navlun', 'Navlun (gemi)', big ? 3400 : container_type.includes('20') ? 2300 : 1250, 'USD'), L('sigorta', 'Sigorta', Math.round(total * 0.0035), 'USD'), L('banka', 'Banka / transfer masrafı', 70, 'USD'),
      ...(status >= 5 ? [L('vergi', 'Gümrük vergileri', Math.round(total * 42.8 * 0.1), 'TRY'), L('musavir', 'Gümrük müşaviri ücreti', 9500, 'TRY'), L('nakliye', 'Yurt içi nakliye', big ? 18000 : 12000, 'TRY'), L('antrepo', 'Ardiye', 2500, 'TRY')] : [])];
    await sql`insert into msy.import_costs ${sql({ file_id: f.id, fx_rate: status >= 5 ? 42.8 : 0, lines: sql.json(lines), is_final: final })}`;
  }
  console.log('✓ Örnek veriler eklendi: 3 tedarikçi, 10 ürün, 7 ithalat dosyası.');
} finally { await sql.end(); }
