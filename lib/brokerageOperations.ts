import { BrokerageError, isMedium, partnerMediumName, validDay, type Activity, type PartnerListing } from "./brokerage";
import { INQUIRY_KIND_LABEL, VIEWING_METHOD_LABEL, type Inquiry, type InquiryKind } from "./types";

export const viewingMethods = { ...VIEWING_METHOD_LABEL, on_site: "現地待ち合わせ", other: "その他" } as const;
export const viewingStatuses = { available: "内見可", coordinate: "日程調整", unavailable: "内見不可" } as const;
type ViewingMethod = keyof typeof viewingMethods;
type ViewingStatus = keyof typeof viewingStatuses;
export type ViewingDetails = {
  status: ViewingStatus | "";
  methods: ViewingMethod[];
  booking: string;
  times: string;
  access: string;
  notes: string;
};
export const emptyViewing: ViewingDetails = { status: "", methods: [], booking: "", times: "", access: "", notes: "" };

export const manualChannels = {
  phone: "電話", email: "メール", line: "LINE WORKS", reins: "REINS", portal: "ポータル", other: "その他",
} as const;

export type ManualAgentInquiry = {
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  receivedOn: string;
  channel: keyof typeof manualChannels;
  kind: InquiryKind;
  partnerListing?: Pick<PartnerListing, "company" | "medium">;
};
export type FormAgentInquiry = Pick<Inquiry,
  "id" | "company_name" | "contact_name" | "email" | "phone" | "message" | "status" |
  "created_at" | "kind" | "viewing_preferred_at" | "viewing_method"
>;
export type AgentInquiry =
  | { source: "manual"; id: string; details: ManualAgentInquiry; revision: number; comment: string }
  | { source: "form"; id: string; details: FormAgentInquiry; revision: number; comment: string };

function invalid(message: string): never {
  throw new BrokerageError(message);
}

export function operationRevision(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value >= 2147483647)
    invalid("画面を開き直してから保存してください");
  return value;
}

function field(value: unknown, limit: number, label: string, required = false): string {
  if (typeof value !== "string" || value.length > limit || value.includes("\0") || (required && !value.trim()))
    invalid(`${label}を確認してください（${limit}文字以内）`);
  return value.trim();
}

function object(value: unknown, error: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid(error);
  return value as Record<string, unknown>;
}

function member<T extends Record<string, string>>(map: T, value: unknown): value is keyof T & string {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(map, value);
}

export function viewingInput(value: unknown): ViewingDetails {
  const { status, methods, booking, times, access, notes } = object(value, "内見情報を確認してください");
  if (status !== "" && !member(viewingStatuses, status)) invalid("内見の受付状況を確認してください");
  if (!Array.isArray(methods) || !methods.every((method) => member(viewingMethods, method)))
    invalid("内見方法を確認してください");
  return {
    status, methods: [...new Set(methods)], booking: field(booking, 300, "予約方法・受付窓口"),
    times: field(times, 300, "案内可能な曜日・時間帯"), access: field(access, 2000, "集合場所・鍵の受け渡し"),
    notes: field(notes, 4000, "内見時の注意点"),
  };
}

export function manualAgentInput(value: unknown, today: string): ManualAgentInquiry {
  const { companyName, contactName, email, phone, receivedOn, channel, kind, partnerListing } = object(value, "業者情報を確認してください");
  if (!validDay(receivedOn) || receivedOn > today) invalid("問い合わせ日を確認してください");
  if (!member(manualChannels, channel) || !member(INQUIRY_KIND_LABEL, kind)) invalid("受付経路・問い合わせ種別を確認してください");
  const address = field(email, 254, "メールアドレス");
  if (address && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(address)) invalid("メールアドレスを確認してください");
  return {
    companyName: field(companyName, 160, "会社名", true), contactName: field(contactName, 160, "担当者"),
    phone: field(phone, 50, "電話番号"), email: address, receivedOn, channel, kind,
    ...(partnerListing == null ? {} : { partnerListing: partnerAttribution(partnerListing) }),
  };
}

function partnerAttribution(value: unknown): NonNullable<ManualAgentInquiry["partnerListing"]> {
  const { company, medium } = object(value, "問い合わせ元の他社掲載を確認してください");
  if (medium !== "other" && !isMedium(medium)) invalid("問い合わせ元の媒体を確認してください");
  return { company: field(company, 160, "掲載会社", true), medium };
}

export function partnerInquiryActivity(inquiries: ManualAgentInquiry[]): Pick<Activity, "partnerInquiryCount" | "partnerInquiryNotes"> {
  const bySource = new Map<string, number>();
  let count = 0;
  for (const { partnerListing } of inquiries) {
    if (!partnerListing) continue;
    const label = partnerListing.company + "・" + partnerMediumName(partnerListing.medium);
    bySource.set(label, (bySource.get(label) ?? 0) + 1);
    count++;
  }
  const notes = [...bySource].sort(([a], [b]) => a.localeCompare(b, "ja"))
    .map(([label, total]) => `${label} ${total}件`).join("\n");
  return { partnerInquiryCount: count || null, partnerInquiryNotes: notes.length > 1000 ? notes.slice(0, 999) + "…" : notes };
}

export function agentComment(value: unknown) {
  return field(value, 4000, "コメント");
}
