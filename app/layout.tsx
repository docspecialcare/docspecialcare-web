import type { Metadata } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: "DocSpecialCare: care pathways on Stellar",
  description:
    "Book a physician, get referred to a specialist, run lab tests and collect medication. Payments escrowed by a Soroban contract; records end-to-end encrypted.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
