export type ReportForm = {
  recipient: string;
  number: number | null;
  companyAddress: string;
  representative: string;
  agent: string;
  phone: string;
  registryName: string;
  registryDate: string;
  registryNumber: string;
  printAdvertisingDates: string;
  prMedia?: string | null;
  visits: boolean;
  referrals: boolean;
  otherActivity: boolean;
  customerCalls: number | null;
  agentCalls: number | null;
};

export const blankReportForm: ReportForm = {
  recipient: "", number: null, companyAddress: "", representative: "", agent: "", phone: "",
  registryName: "", registryDate: "", registryNumber: "", printAdvertisingDates: "", prMedia: null,
  visits: false, referrals: false, otherActivity: false, customerCalls: null, agentCalls: null,
};

export const reportFormTextFields = [
  { key: "recipient", label: "宛名（敬称を含む）", max: 120 },
  { key: "companyAddress", label: "会社所在地", max: 150 },
  { key: "representative", label: "代表者名", max: 60 },
  { key: "agent", label: "担当者名", max: 60 },
  { key: "phone", label: "会社電話番号", max: 50 },
  { key: "registryName", label: "登録指定流通機構名", max: 80 },
  { key: "registryNumber", label: "登録物件番号", max: 36 },
] as const;

export const reportPrintAdvertisingLimit = 160;
export const reportPrMediaLimit = 180;

export const reportFormActivityFields = [
  ["visits", "個別訪問"],
  ["referrals", "他店紹介"],
  ["otherActivity", "その他"],
] as const;
