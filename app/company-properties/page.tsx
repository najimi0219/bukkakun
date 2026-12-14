import type { Metadata } from "next";
import { BrokerageCompanyView } from "@/components/BrokerageWorkspace";

export const metadata: Metadata = {
  title: "会社の物件確認 | BukkenLink",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default BrokerageCompanyView;
