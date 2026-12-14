import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Instrument_Serif } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ServiceWorkerRegister } from "@/components/shell/sw-register";
import { ThemeProvider } from "@/components/theme-provider";
import { DeploymentUpdates } from "@/components/shell/deployment-updates";
import { MotionLayer } from "@/components/motion/motion-layer";
import { APP_VERSION } from "@/lib/build-version";
import "./globals.css";

/** The display face: page titles, the wordmark and the big figures. Everything else stays in Geist. */
const display = Instrument_Serif({ weight: "400", subsets: ["latin"], variable: "--font-instrument-serif", display: "swap" });

export const metadata: Metadata = {
  title: { default: "TeamTrack", template: "%s · TeamTrack" },
  description: "Team task & time management",
  applicationName: "TeamTrack",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon-192.png" },
  appleWebApp: { capable: true, title: "TeamTrack", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eaf4f4" },
    { media: "(prefers-color-scheme: dark)", color: "#17181a" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-app-version={APP_VERSION} className={`${GeistSans.variable} ${GeistMono.variable} ${display.variable}`} suppressHydrationWarning>
      <body className="antialiased">
        <ThemeProvider>
          <TooltipProvider delayDuration={200}>{children}</TooltipProvider>
          <Toaster richColors position="top-center" />
          <DeploymentUpdates />
          <MotionLayer />
        </ThemeProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
