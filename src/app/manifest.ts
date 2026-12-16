import type { MetadataRoute } from 'next';

// Telefonda "Ana ekrana ekle" ile kısayol oluşturulduğunda kullanılan ad ve simge.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'MSY İthalat Yönetim Sistemi',
    short_name: 'MSY İthalat',
    start_url: '/',
    display: 'standalone',
    background_color: '#0f1012',
    theme_color: '#0f1012',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
