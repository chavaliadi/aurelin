import type { Metadata } from "next";
import "./globals.css";
import { Inter, JetBrains_Mono } from 'next/font/google';
import { ConvexClientProvider } from '@/app/ConvexClientProvider';
import { ClerkProvider } from '@clerk/nextjs'
import Provider from "./provider";

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-sans',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: "Aurelin",
  description: "An explainable code intelligence platform combining deterministic static analysis with AI-guided reasoning.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ClerkProvider>
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body
       className={inter.className}
       >
        <ConvexClientProvider>
          <Provider>
            {children}
            </Provider>
            </ConvexClientProvider>
      </body>
    </html>
    </ClerkProvider>
  );
}
