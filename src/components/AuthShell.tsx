export default function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth">
      <div className="art">
        <div className="brand"><b>MSY</b>PROFESSIONAL</div>
        <div><h1 className="big">İthalat Yönetim Sistemi</h1><p>Sipariş, belge, kontrol, ödeme ve maliyet; her ithalat tek dosyada.</p></div>
        <p style={{ fontSize: 13, color: '#7d838b' }}>Yalnızca yetkili kullanıcılar içindir. Tüm girişler kayıt altındadır.</p>
      </div>
      <div className="fm"><div className="lbox">{children}</div></div>
    </div>
  );
}
