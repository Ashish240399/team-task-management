import type { NextConfig } from "next";
import { randomUUID } from "node:crypto";

// Next evaluates this config in multiple build workers. Share the local build marker
// through their inherited environment so both bundles identify the same release.
const appVersion = process.env.VERCEL_DEPLOYMENT_ID || (process.env.TEAMTRACK_LOCAL_BUILD_ID ??= randomUUID());

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_APP_VERSION: appVersion },
  async headers() {
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] }];
  },
};

export default nextConfig;
