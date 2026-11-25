import type { NextConfig } from "next";
import { randomUUID } from "node:crypto";

// Inlined into both bundles so a deployment has one public client/server marker.
const appVersion = process.env.VERCEL_DEPLOYMENT_ID || randomUUID();

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_APP_VERSION: appVersion },
  async headers() {
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] }];
  },
};

export default nextConfig;
