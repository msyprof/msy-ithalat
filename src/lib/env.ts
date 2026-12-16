// Not: Bu dosya Netlify arka plan fonksiyonunda (netlify/functions/ai-job-background) da kullanıldığı için 'server-only' işaretlenmedi; yalnızca sunucuda içe aktarılır.

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Ortam değişkeni eksik: ${name}`);
  return v;
}

export const env = {
  get dbUrl() {
    const raw = (process.env.APP_DATABASE_URL || need('DATABASE_URL')).trim();
    const pw = process.env.APP_DB_PASSWORD?.trim();
    if (!pw || !/\[YOUR-[A-Z-]*PASSWORD\]/.test(raw)) return raw;
    // Şifre ayrı ortam değişkeninde tutulur; adresteki yer tutucuya güvenli biçimde yerleştirilir.
    const u = new URL(raw.replace(/\[YOUR-[A-Z-]*PASSWORD\]/, 'x'));
    u.password = encodeURIComponent(pw);
    return u.toString();
  },
  get authSecret() {
    const s = need('AUTH_SECRET');
    if (s.length < 32) throw new Error('AUTH_SECRET en az 32 karakter olmalı');
    return s;
  },
  get setupToken() { return process.env.SETUP_TOKEN || ''; },
  get appUrl() { return (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, ''); },
  get cookieSecure() { return process.env.COOKIE_INSECURE !== '1' && process.env.NODE_ENV === 'production'; },
};
