import type { Metadata } from "next"
import { Geist_Mono, Inter } from "next/font/google"
import { cn } from "@/lib/utils"
import "./globals.css"

export const metadata: Metadata = {
  title: "Scribe",
  description:
    "A simple, fast notes app to capture ideas and stay organized — from any device.",
}

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" })

const fontMono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono" })

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The theme script changes the class before React starts.
    <html
      lang="en"
      suppressHydrationWarning
      className={cn("font-sans antialiased", inter.variable, fontMono.variable)}
    >
      <body>{children}</body>
    </html>
  )
}
