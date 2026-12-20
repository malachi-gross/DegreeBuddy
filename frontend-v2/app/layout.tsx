import type { Metadata } from "next";
import { Outfit } from "next/font/google";
import "./globals.css";
import Providers from "./providers";
import Shell from "@/components/Shell";

const outfit = Outfit({ subsets: ["latin"], variable: "--font-outfit", weight: ["400", "500", "600", "700"] });
export const metadata: Metadata = { title: "Pathfinder", description: "Plan your degree, check every requirement." };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={outfit.variable}>
      <body className="min-h-screen antialiased">
        <Providers><Shell>{children}</Shell></Providers>
      </body>
    </html>
  );
}
