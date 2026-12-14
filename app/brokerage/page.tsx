import type { Metadata } from "next";
import { BrokerageWorkspace } from "@/components/BrokerageWorkspace";

export const metadata: Metadata = {
  title: "会社別・媒介管理 | BukkenLink",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default BrokerageWorkspace;
