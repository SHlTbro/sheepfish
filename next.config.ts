import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["sharp", "pg"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
