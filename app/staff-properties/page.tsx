import type { Metadata } from "next";
import { BrokerageCompanyView } from "@/components/BrokerageWorkspace";

// 社内共有リンクの入口。表示範囲はURLのトークンからサーバーが決める。
export const metadata: Metadata = {
  title: "社内共有・物件確認 | BukkenLink",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default BrokerageCompanyView;
