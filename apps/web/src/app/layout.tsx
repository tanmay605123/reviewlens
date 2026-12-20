import { APP_NAME, APP_TAGLINE } from "@reviewlens/shared";
import type { Metadata } from "next";
import { Atkinson_Hyperlegible, Inter, Source_Serif_4 } from "next/font/google";
import type { ReactNode } from "react";
import { PrefsProvider } from "@/components/prefs-provider";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  variable: "--font-source-serif",
  display: "swap",
});

const atkinson = Atkinson_Hyperlegible({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-atkinson",
  display: "swap",
});

export const metadata: Metadata = {
  title: `${APP_NAME} — Evidence-Linked Literature Review & Paper Comparison`,
  description: APP_TAGLINE,
};

const themeInitScript = `try{var v=localStorage.getItem("color-scheme");if(v==="light"||v==="dark"){document.querySelector('meta[name="color-scheme"]').content=v;}if(localStorage.getItem("rl-contrast")==="high"){document.documentElement.dataset.contrast="high";}if(localStorage.getItem("rl-dyslexic")==="true"){document.documentElement.dataset.dyslexic="true";}}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${sourceSerif.variable} ${atkinson.variable}`}
      suppressHydrationWarning
    >
      <head>
        <meta name="color-scheme" content="light dark" />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        <PrefsProvider>{children}</PrefsProvider>
      </body>
    </html>
  );
}
