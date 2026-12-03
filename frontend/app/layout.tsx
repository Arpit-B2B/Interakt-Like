import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import './globals.css';
import { AuthProvider } from '@/context/AuthContext';
import { PwaProvider } from '@/context/PwaContext';
import InstallBanner from '@/components/pwa/InstallBanner';
import NetworkAndUpdateBanner from '@/components/pwa/NetworkAndUpdateBanner';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0f172a',
  interactiveWidget: 'resizes-content',
};

export const metadata: Metadata = {
  title: 'B Chat - WhatsApp Sales, CRM & Team Management',
  description: 'Convert WhatsApp conversations into revenue. WhatsApp Business sales, CRM, and team management platform.',
  applicationName: 'B Chat',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'B Chat',
  },
  icons: {
    icon: [
      { url: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512x512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [
      { url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="antialiased bg-slate-50 text-slate-900 selection:bg-emerald-500 selection:text-white">
        <Script src="/pwa-early.js" strategy="beforeInteractive" />
        <AuthProvider>
          <PwaProvider>
            <NetworkAndUpdateBanner />
            {children}
            <InstallBanner />
          </PwaProvider>
        </AuthProvider>
      </body>
    </html>
  );
}