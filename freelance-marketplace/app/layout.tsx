import type { Metadata } from "next";
import "./globals.css";
import Providers from "@/lib/providers";
import AuthProvider from "@/components/providers/session-provider";
import { Toaster } from "sonner";
import { Oswald } from "next/font/google";
import "./globals.css";

const oswald = Oswald({
  subsets: ["latin"],
  variable: "--font-oswald",
});

export const metadata: Metadata = {
  title: "Freelanzo | Find work. Hire talent.",
  description: "A simpler way to find freelance work, hire trusted talent and manage projects.",
};

export default function RootLayout({ 
  children, 
}: { 
  children: React.ReactNode 
}) { 
  return ( 
  <html lang="en" className={oswald.variable}> 
  <body className="bg-[#f7f7f5] text-slate-950 antialiased"> 
    <Providers>
      <AuthProvider>{children}</AuthProvider>
      <Toaster richColors position="top-right" />
      </Providers> 
    </body> 
    </html> 
    ) 
  }
