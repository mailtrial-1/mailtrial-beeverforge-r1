import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MailTrial",
  description: "Multi-user webmail on Mailtrap free tier",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}