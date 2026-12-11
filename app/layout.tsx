import type { Metadata } from "next";
import { Bebas_Neue, DM_Sans, JetBrains_Mono } from "next/font/google";
import { Toaster } from "sonner";
import RefreshToHome from "@/components/RefreshToHome";
import "./globals.css";

const bebasNeue = Bebas_Neue({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-display",
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-body",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
});

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "TCL Alirajpur — Live Cricket Scoring & Broadcast",
  description: "Official TCL Alirajpur cricket live scoring, match fixtures, points table & multi-camera broadcast platform",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${bebasNeue.variable} ${dmSans.variable} ${jetbrainsMono.variable}`} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var p=window.location.pathname;if(p.indexOf('/overlay')===0||p.indexOf('/live/')===0){document.documentElement.classList.add('obs-overlay-mode');}}catch(e){}`,
          }}
        />
      </head>
      <body className="font-body antialiased bg-[var(--bg-primary)] text-[var(--text-primary)] min-h-screen">
        <RefreshToHome />
        {children}
        <Toaster
          position="top-right"
          theme="light"
          toastOptions={{
            style: {
              background: "var(--bg-card)",
              border: "1px solid var(--border)",
              color: "var(--text-primary)",
            },
          }}
        />
      </body>
    </html>
  );
}
