import type { Metadata } from "next";
import { Public_Sans, Zilla_Slab } from "next/font/google";
import "./globals.css";
import Providers from "./providers";
import Shell from "@/components/Shell";
import { LANDING } from "@/lib/landing";

const body = Public_Sans({ subsets: ["latin"], variable: "--font-body", weight: ["400", "500", "600", "700", "800"] });
const slab = Zilla_Slab({ subsets: ["latin"], variable: "--font-slab", weight: ["500", "600", "700"] });
export const metadata: Metadata = { metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://degreebuddy.com"), title: "DegreeBuddy", description: "Plan your degree, check every requirement." };

// Runs before first paint so a dark-mode student never sees a white flash.
const THEME_SCRIPT = `try{var t=localStorage.getItem("degreebuddy.theme");if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t}catch(e){}`;

// The landing page opens the student's own school, also before first paint (see app/page.tsx).
const SLUGS = LANDING.map((s) => s.slug);
const SCHOOL_SCRIPT = `if(location.pathname==="/"){var s;try{s=localStorage.getItem("degreebuddy.school")}catch(e){}document.documentElement.dataset.school=${JSON.stringify(SLUGS)}.indexOf(s)<0?${JSON.stringify(SLUGS[0])}:s}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${body.variable} ${slab.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT + SCHOOL_SCRIPT }} /></head>
      <body className="min-h-screen antialiased">
        <Providers><Shell>{children}</Shell></Providers>
      </body>
    </html>
  );
}
