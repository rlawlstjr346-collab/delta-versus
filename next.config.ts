import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const nextConfig: NextConfig = {
  devIndicators: false,
  images: { unoptimized: true },
};

if (process.env.NODE_ENV === "development") void initOpenNextCloudflareForDev();

export default nextConfig;
