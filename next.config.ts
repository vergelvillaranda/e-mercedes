import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes:{
    '/programs/*/export':['./src/features/exports/fonts/*'],
    '/programs/*/*/export':['./src/features/exports/fonts/*'],
  },
  experimental:{staleTimes:{dynamic:30,static:30}},
  allowedDevOrigins: ["127.0.0.1", "[::1]"],
};

export default nextConfig;
