import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'ClientComm — Intelligent Client Communication',
  description: 'AI-powered client communication for professional service firms',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        {/* Runs synchronously before paint — prevents flash of wrong theme */}
        <script dangerouslySetInnerHTML={{ __html: `
          try {
            if (localStorage.getItem('lyo_theme') === 'dark') {
              document.documentElement.setAttribute('data-theme', 'dark');
            }
          } catch(e) {}
        `}} />
      </head>
      <body>{children}</body>
    </html>
  );
}
