import type { NextConfig } from "next";

// Wartości publiczne są wbudowywane w JS już przy budowaniu podglądu.
if (process.env.VERCEL_ENV === "preview" && process.env.NEXT_PUBLIC_SUPABASE_URL?.includes("abusaimjedrkcxfcocuq")) {
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
}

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
