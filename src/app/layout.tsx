import type { Metadata, Viewport } from 'next';
import { AuthProvider } from '@/components/auth/AuthProvider';
import { DesktopUpdateGate } from '@/components/home/DesktopUpdateGate';
import { Header } from '@/components/layout/Header';
import '../../public/cv/design.css';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL('https://model.chemvault.science'),
  applicationName: 'Molecule Studio',
  icons: {
    icon: { url: '/cv/mark.svg', type: 'image/svg+xml' },
    apple: '/assets/chemvault-apple-touch-icon.png'
  }
};

export const viewport: Viewport = { themeColor: '#f7f8fa', colorScheme: 'light' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <link rel="preload" as="style" href="/cv/shell.css?v=79e6d8feee01" />
      </head>
      <body>
        <AuthProvider>
          <Header />
          {children}
          <DesktopUpdateGate />
        </AuthProvider>
      </body>
    </html>
  );
}
