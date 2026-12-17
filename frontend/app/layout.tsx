import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Grubbs Leave",
  description: "Employee leave requests and HR decisions",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
