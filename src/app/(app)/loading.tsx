// Sayfa geçişlerinde anında görünen iskelet ekran; veriler gelince yerini gerçek içerik alır.
export default function Loading() {
  const bar = (w: string, h = 14) => <div style={{ width: w, height: h, borderRadius: 6, background: 'linear-gradient(90deg,#e4e6ea,#f1f2f4,#e4e6ea)', backgroundSize: '200% 100%', animation: 'sk 1.2s linear infinite' }} />;
  return (<div aria-busy="true" aria-label="Yükleniyor">
    <style>{'@keyframes sk{from{background-position:200% 0}to{background-position:-200% 0}}'}</style>
    <div style={{ display: 'grid', gap: 10, marginBottom: 22 }}>{bar('320px', 28)}{bar('220px')}</div>
    <div className="kpis">{[0, 1, 2, 3].map(i => <div className="kpi" key={i}>{bar('60%')}<div style={{ height: 10 }} />{bar('40%', 26)}</div>)}</div>
    <div className="card" style={{ display: 'grid', gap: 14 }}>{[0, 1, 2, 3, 4, 5].map(i => <div key={i}>{bar(`${90 - i * 7}%`)}</div>)}</div>
  </div>);
}
