import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["exceljs", "bcryptjs"],
  reactStrictMode: false,
};

export default nextConfig;
