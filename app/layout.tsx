import type { Metadata, Viewport } from "next";
import { Anybody } from "next/font/google";
import "./globals.css";

// One variable family. Its width axis is what lets the temperature "feel" hot or cold.
const anybody = Anybody({ subsets: ["latin"], axes: ["wdth"], variable: "--font-anybody" });

export const metadata: Metadata = {
  title: "Chain Weather: live weather for Ethereum",
  description: "Gas is the temperature, whales are lightning, stablecoins are rain. A live weather report for Ethereum mainnet.",
};

export const viewport: Viewport = { themeColor: "#262B33" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={anybody.variable}>
      <body>{children}</body>
    </html>
  );
}
