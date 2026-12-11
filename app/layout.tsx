import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'ScopeFork — Get on the same page.', description: 'Turn a client request into an editable, evidence-backed project brief.' };
export default function RootLayout({ children }: Readonly<{children: React.ReactNode}>) { return <html lang="en"><body>{children}</body></html>; }
