import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MEL01CD — Security Programming Progress",
  description: "Programming progress by SP stage · CCTV cameras & EACS doors",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
