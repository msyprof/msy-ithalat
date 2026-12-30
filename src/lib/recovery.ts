// Sitenin yeniden kurulması için saklanması gereken gizli bilgilerin ADLARI (değerleri asla burada veya sistemde tutulmaz).
export const KEYS: { k: string; what: string; where: string; critical?: boolean }[] = [
  { k: 'BACKUP_KEY', what: 'Veritabanı yedeğini açar', where: 'Sizin saklama yerinizde (kasa veya şifre yöneticisi). GitHub bu anahtarı kullanır ama değerini bir daha göstermez, oradan kopyalanamaz.', critical: true },
  { k: 'STORAGE_KEY', what: 'Belge dosyalarının şifresini açar (yedekte ve sistemde)', where: 'Netlify → msy-ithalat → Project configuration → Environment variables', critical: true },
  { k: 'DB_PASSWORD', what: 'Supabase veritabanı şifresi', where: 'Supabase → Project Settings → Database (yenisi verilebilir)' },
  { k: 'APP_DB_PASSWORD', what: 'Uygulamanın veritabanı kullanıcısının şifresi', where: 'Netlify ve GitHub Secrets (yenisi verilebilir)' },
  { k: 'AUTH_SECRET', what: 'Oturum ve doğrulama kodları', where: 'Netlify (yenisi verilirse herkes yeniden giriş yapar)' },
  { k: 'SUPABASE_SECRET_KEY', what: 'Belge deposuna erişim', where: 'Supabase → Project Settings → API Keys (yenisi alınabilir)' },
  { k: 'ANTHROPIC_API_KEY', what: 'Yapay zekâ (belge okuma, GTİP)', where: 'console.anthropic.com (yenisi alınabilir)' },
  { k: 'RESEND_API_KEY', what: 'E-posta gönderimi (giriş kodları)', where: 'resend.com (yenisi alınabilir)' },
  { k: 'GITHUB_TOKEN', what: 'Yedek indirme ve yedek işlemleri', where: 'GitHub → Settings → Developer settings → Fine-grained tokens (yenisi alınabilir)' },
];
