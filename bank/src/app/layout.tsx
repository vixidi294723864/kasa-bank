import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BankSawrk – bank do nauki i zabawy",
  description: "Symulator banku: konta, karty, przelewy, płatność kodem, lokaty, kredyty, podatki i wypłaty.",
  applicationName: "BankSawrk",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#dc2626",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pl">
      <body>{children}</body>
    </html>
  );
}
