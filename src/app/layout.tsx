import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'MSY İthalat Yönetim Sistemi',
  robots: { index: false, follow: false },
  appleWebApp: { title: 'MSY İthalat', capable: true, statusBarStyle: 'black' },
};
export const viewport = { themeColor: '#0f1012' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="tr"><body>{children}</body></html>);
}
