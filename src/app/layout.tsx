import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "KasaSklep – symulator kasy fiskalnej",
  description: "Symulator kasy sklepowej do nauki i zabawy: produkty, paragony, rabaty, zwroty, klienci i raporty.",
  applicationName: "KasaSklep",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#059669",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pl">
      <body>{children}</body>
    </html>
  );
}
