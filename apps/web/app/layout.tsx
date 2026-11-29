import './globals.css';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { Playfair_Display, JetBrains_Mono } from 'next/font/google';

const serif = Playfair_Display({ subsets: ['latin'], variable: '--font-serif', weight: ['600', '800'], display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono-face', display: 'swap' });

export const metadata = {
  title: 'LAZARUS: the open-source resurrection crew',
  description: 'Resurrect dead npm libraries, and prove the revived code behaves exactly like the original.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${serif.variable} ${mono.variable}`}>
      <body className="font-sans">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[60] focus:bg-monitor focus:px-3 focus:py-2 focus:text-bg">
          Skip to content
        </a>
        <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-5">
          <Link href="/" className="font-display text-xl font-extrabold tracking-widest text-bone">
            LAZARUS<span className="text-monitor">.</span>
          </Link>
          <nav aria-label="Primary" className="font-mono text-sm text-muted">
            <Link href="/" className="hover:text-bone">The Morgue</Link>
          </nav>
        </header>
        <div id="main" className="mx-auto max-w-5xl px-4 pb-24">{children}</div>
      </body>
    </html>
  );
}
