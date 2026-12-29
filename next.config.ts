import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
  // Nagłówki potrzebne do działania kamery (skaner kodów) na telefonie.
  async headers() {
    return [
      {
        source: "/skaner",
        headers: [
          { key: "Permissions-Policy", value: "camera=(self)" },
        ],
      },
    ];
  },
};

export default nextConfig;
