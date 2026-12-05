import type { Metadata } from "next";
import "./globals.css";
import "./dashboard.css";
import "./refinement.css";
import "./reference-panel.css";
import "./colorful.css";
import "./commerce.css";

export const metadata: Metadata = {
  title: "Healthy Master | Commerce",
  description: "Your private Amazon and Walmart sales dashboard. Explore sales, traffic and product performance across your marketplaces.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
