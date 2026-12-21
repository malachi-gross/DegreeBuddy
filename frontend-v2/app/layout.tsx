import type { Metadata } from "next";
import { Public_Sans, Zilla_Slab } from "next/font/google";
import "./globals.css";
import Providers from "./providers";
import Shell from "@/components/Shell";

const body = Public_Sans({ subsets: ["latin"], variable: "--font-body", weight: ["400", "500", "600", "700", "800"] });
const slab = Zilla_Slab({ subsets: ["latin"], variable: "--font-slab", weight: ["500", "600", "700"] });
export const metadata: Metadata = { title: "DegreeBuddy", description: "Plan your degree, check every requirement." };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${body.variable} ${slab.variable}`}>
      <body className="min-h-screen antialiased">
        <Providers><Shell>{children}</Shell></Providers>
      </body>
    </html>
  );
}
