import type { Metadata } from "next";
import { BrokerageWorkspace } from "@/components/BrokerageWorkspace";

export const metadata: Metadata = {
  title: "会社別・媒介管理 | BukkenLink",
  manifest: "/brokerage.webmanifest",
  appleWebApp: { capable: true, title: "BukkenLink", statusBarStyle: "default" },
  icons: { apple: { url: "/brokerage-icons/apple-touch-icon.png", sizes: "180x180" } },
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default BrokerageWorkspace;
