import {
  BrokerageError,
  advertisingPermissions,
  categories,
  competitorStatuses,
  defaultQuestions,
  isMedium,
  normalizeCounts,
  mediumUrl,
  mandates,
  stages,
  validDay,
  type Activity,
  type FaqItem,
  type Material,
  type ManualReportCounts,
  type Medium,
  type PartnerAdvertising,
  type PartnerListing,
} from "./brokerage";
import { reportFormActivityFields, reportFormTextFields, reportPrMediaLimit, reportPrintAdvertisingLimit, type ReportForm } from "./brokerageReportForm";
type Row = Record<string, unknown>;
function fail(message = "入力項目を確認してください"): never {
  throw new BrokerageError(message);
}
function string(value: unknown, max = 300, empty = false) {
  if (typeof value !== "string" || value.length > max || (!empty && !value.trim()) || value.includes("\0")) fail();
  return value.trim();
}
function date(value: unknown) {
  if (value === "" || value === null) return "";
  if (!validDay(value)) fail("日付を確認してください");
  return value;
}
function rows(value: unknown): Row[] {
  if (!Array.isArray(value) || value.length > 150 || value.some((item) => !item || typeof item !== "object"))
    fail("項目は150件以内で入力してください");
  return value;
}
function price(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0 || value > 9999999999999)
    fail("価格を1円以上で入力してください");
  return value;
}
export function faqInput(value: unknown): FaqItem[] {
  const ids = new Set<string>();
  return rows(value).map((item) => {
    const id = string(item.id, 64);
    if (!/^[a-z0-9_-]+$/.test(id) || ids.has(id)) fail("Q&Aの項目を確認してください");
    ids.add(id);
    const question = Object.prototype.hasOwnProperty.call(defaultQuestions, id)
      ? defaultQuestions[id as keyof typeof defaultQuestions]
      : string(item.question, 150);
    return { id, question, answer: string(item.answer, 4000, true) };
  });
}
export function workspacePatch(body: Row, today: string) {
  if (!Number.isSafeInteger(body.revision)) fail();
  switch (body.field) {
    case "price":
      return { price: price(body.value), before: Number.isSafeInteger(body.before) ? body.before : fail() };
    case "stage": {
      const stage = string(body.value);
      if (!Object.prototype.hasOwnProperty.call(stages, stage)) fail();
      return { stage, before: string(body.before) };
    }
    case "mandate": {
      const kind = string(body.kind, 30, true),
        start = date(body.start),
        end = date(body.end);
      if ((kind && !mandates.includes(kind)) || (start && end && end < start)) fail("媒介の種類と期間を確認してください");
      return { mandate_kind: kind || null, mandate_start: start || null, mandate_end: end || null };
    }
    case "tasks":
      return {
        tasks: rows(body.items).map((item) => ({ text: string(item.text), done: item.done === true, due: date(item.due) })),
      };
    case "competition": {
      const checked = date(body.checked);
      if (!checked || checked > today) fail("競合物件の最終確認日を入力してください");
      const ids = new Set();
      const items = rows(body.items).map((item) => {
        const id = string(item.id, 64),
          status = string(item.status);
        if (ids.has(id) || !Object.prototype.hasOwnProperty.call(competitorStatuses, status)) fail();
        ids.add(id);
        const drawingId = item.drawingId ? string(item.drawingId, 36) : "";
        if (drawingId && !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(drawingId)) fail("図面の指定を確認してください");
        const unavailable = item.drawingUnavailable;
        const lastActiveOn = date(item.lastActiveOn ?? "");
        const soldCheckedOn = date(item.soldCheckedOn ?? "");
        if (lastActiveOn > today || soldCheckedOn > today || (lastActiveOn && soldCheckedOn && lastActiveOn > soldCheckedOn)) {
          fail("成約の確認日を確認してください");
        }
        const soldBasis = item.soldBasis;
        if (soldBasis != null && soldBasis !== "reins_missing" && soldBasis !== "confirmed") fail("成約の確認方法を確認してください");
        return {
          id,
          name: string(item.name, 120),
          price: item.price === null ? null : price(item.price),
          status,
          note: string(item.note, 300, true),
          ...(status === "sold" && lastActiveOn ? { lastActiveOn } : {}),
          ...(status === "sold" && soldCheckedOn ? { soldCheckedOn } : {}),
          ...(status === "sold" && soldBasis ? { soldBasis } : {}),
          ...(drawingId
            ? { drawingId, ...(item.drawingPrice != null ? { drawingPrice: price(item.drawingPrice) } : {}) }
            : unavailable === "missing" || unavailable === "request" || unavailable === "notFound"
              ? { drawingUnavailable: unavailable }
              : {}),
        };
      });
      return { competition: { checked, items } };
    }
    default:
      return fail();
  }
}
function reportCount(value: unknown) {
  if (value === null) return null;
  if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1000000) return value;
  return fail("件数は0以上の整数で入力してください");
}

export function activityInput(value: unknown): Activity {
  if (!value || typeof value !== "object") fail();
  const a = value as Row;
  return {
    calls: reportCount(a.calls),
    emails: reportCount(a.emails),
    tours: reportCount(a.tours),
    partnerInquiryCount: reportCount(a.partnerInquiryCount ?? null),
    partnerInquiryNotes: string(a.partnerInquiryNotes ?? "", 1000, true),
    inquiryNotes: string(a.inquiryNotes ?? "", 1000, true),
    comment: string(a.comment, 5000, true),
    other: string(a.other, 2000, true),
    ongoing: string(a.ongoing, 2000, true),
  };
}

export function reportFormInput(value: unknown, today: string): ReportForm {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("帳票の入力内容を確認してください");
  const row = value as Row;
  const form = {
    number: reportCount(row.number),
    registryDate: date(row.registryDate),
    customerCalls: reportCount(row.customerCalls),
    agentCalls: reportCount(row.agentCalls),
    printAdvertisingDates: string(row.printAdvertisingDates ?? "", reportPrintAdvertisingLimit, true),
    prMedia: row.prMedia == null ? null : string(row.prMedia, reportPrMediaLimit, true),
  } as ReportForm;
  if (form.number === 0) fail("報告No.は1以上で入力してください");
  if (form.registryDate > today) fail("レインズの登録年月日を確認してください");
  for (const { key, max } of reportFormTextFields) form[key] = string(row[key], max, true);
  for (const [key] of reportFormActivityFields) form[key] = row[key] === true;
  return form;
}
export function manualReportInput(value: unknown): ManualReportCounts {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("媒体別の手入力値を確認してください");
  const entered: ManualReportCounts = {};
  for (const [key, counts] of Object.entries(value)) {
    if (!isMedium(key)) fail("媒体名を確認してください");
    entered[key] = normalizeCounts(counts);
  }
  return entered;
}
export function partnerAdvertisingInput(value: unknown): Omit<PartnerAdvertising, "revision"> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail();
  const { permission, listings } = value as Row;
  if (typeof permission !== "string" || !Object.hasOwn(advertisingPermissions, permission))
    fail("他社広告の可否を選択してください");
  if (!Array.isArray(listings) || listings.length > 50) fail("他社掲載は50件以内で登録してください");
  const ids = new Set<string>();
  const entries = rows(listings).map((row): PartnerListing => {
    const id = string(row.id, 36);
    const company = string(row.company, 160);
    const { medium } = row;
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) || ids.has(id) ||
        (medium !== "other" && !isMedium(medium))) fail("他社掲載の媒体・項目を確認してください");
    ids.add(id);
    let url: string | null;
    try {
      url = mediumUrl(medium === "other" ? "website" : medium, row.url);
    } catch {
      fail("掲載媒体に対応する、認証情報を含まない公開HTTPS URLを入力してください");
    }
    if (!url) fail("他社掲載の公開URLを入力してください");
    return { id, company, medium, url };
  });
  return { permission: permission as PartnerAdvertising["permission"], listings: entries };
}
export function screenshot(input: unknown) {
  if (
    typeof input !== "string" ||
    input.length > 480000 ||
    !/^data:image\/(?:png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/)[A-Za-z0-9+/]+=*$/.test(input)
  )
    fail("グラフは350KB程度までのPNGまたはJPEGを使用してください");
  return input;
}
export function graphInputs(value: unknown) {
  const result: Partial<Record<Medium, string | null>> = {};
  for (const [key, data] of Object.entries(value || {})) {
    if (!isMedium(key)) fail();
    result[key] = data === null ? null : screenshot(data);
  }
  return result;
}
export function fileInput(body: Row, linkOnly: boolean) {
  const category = string(body.category) as Material["category"];
  if (!Object.prototype.hasOwnProperty.call(categories, category)) fail();
  const name = string(body.name, 240);
  if (linkOnly) {
    if (category === "flyer") fail();
    const link = string(body.link, 1800);
    if (!/^(?:[a-zA-Z]:[\\/]|\\\\|\/[^/])/.test(link)) {
      let url: URL;
      try {
        url = new URL(link);
      } catch {
        fail("HTTPSのURLまたはフルパスを入力してください");
      }
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        /[?&#](?:token|access_token|password|session|auth|signature)=/i.test(decodeURIComponent(url.search + url.hash))
      )
        fail("認証情報を含まないHTTPSのURLを入力してください");
      return { category, name, link: url.href, extension: null };
    }
    return { category, name, link, extension: null };
  }
  const extension = name.split(".").pop()?.toLowerCase();
  if (
    !extension ||
    !(category === "flyer" ? /^(pdf|png|jpe?g|webp)$/ : /^(pdf|png|jpe?g|webp|docx?|xlsx?|pptx?|csv|zip|txt)$/).test(
      extension,
    )
  )
    fail("このファイル形式には対応していません");
  return { category, name, link: null, extension };
}
