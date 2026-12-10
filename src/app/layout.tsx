import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ServiceWorkerRegister } from "@/components/shell/sw-register";
import { ThemeProvider } from "@/components/theme-provider";
import { DeploymentUpdates } from "@/components/shell/deployment-updates";
import { MotionLayer } from "@/components/motion/motion-layer";
import { APP_VERSION } from "@/lib/build-version";
import "./globals.css";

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
    { media: "(prefers-color-scheme: light)", color: "#4f46e5" },
    { media: "(prefers-color-scheme: dark)", color: "#1e1b4b" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-app-version={APP_VERSION} className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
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
