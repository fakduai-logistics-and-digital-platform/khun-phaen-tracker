import type { Metadata } from "next";
import "./globals.css";
import { lineSeed } from "./fonts";
import { AppProviders } from "@/components/app-providers";
import { DISCORD_BOOT_SCRIPT } from "@/lib/discord/boot-script";
import { PALETTE_INIT_SCRIPT } from "@/lib/palette";

// Every page is a client component that loads its data in the browser, so the whole app can be exported as static HTML.
export const dynamic = "force-static";

export const metadata: Metadata = {
  metadataBase: new URL("https://fakduai-logistics-and-digital-platform.github.io/khun-phaen-tracker/"),
  title: "Khun Phaen — ระบบจัดการงาน",
  description: "Khun Phaen คือระบบจัดการงานสำหรับทีม จัดการงาน, sprint, test cases และอื่นๆ",
  openGraph: {
    type: "website",
    locale: "th_TH",
    siteName: "Khun Phaen",
    title: "Khun Phaen — ระบบจัดการงาน",
    description: "ระบบจัดการงานสำหรับทีม จัดการงาน, sprint, test cases และอื่นๆ",
    images: [{ url: "logo-light.svg", width: 340, height: 340, alt: "Khun Phaen" }],
  },
  twitter: {
    card: "summary",
    title: "Khun Phaen — ระบบจัดการงาน",
    description: "ระบบจัดการงานสำหรับทีม จัดการงาน, sprint, test cases และอื่นๆ",
    images: ["logo-light.svg"],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="th" className={lineSeed.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: DISCORD_BOOT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: PALETTE_INIT_SCRIPT }} />
      </head>
      <body>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
