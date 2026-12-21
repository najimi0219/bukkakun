import type { ReportForm } from "./brokerageReportForm";

export const media = {
  reins: { name: "レインズ", domains: ["reins.jp", "reins.or.jp"] },
  suumo: { name: "SUUMO", domains: ["suumo.jp", "suumo-knowledge.com"] },
  athome: { name: "アットホーム", domains: ["athome.jp", "athome.co.jp"] },
  homes: { name: "LIFULL HOME'S", domains: ["homes.co.jp", "lifull.com", "lifull.my.site.com"] },
  realestate: { name: "リアルエステート", domains: ["realestate.co.jp"] },
  japanproperty: { name: "ジャパンプロパティ", domains: ["japan-property.jp"] },
  website: { name: "自社HP", domains: [] },
  yahoo: { name: "Yahoo!不動産", domains: ["realestate.yahoo.co.jp"] },
  rakumachi: { name: "楽待", domains: ["rakumachi.jp"] },
  kenbiya: { name: "健美家", domains: ["kenbiya.com"] },
} as const;

export const listingStatuses = {
  unknown: "未確認",
  listed: "掲載中",
  configured: "反映待ち",
  draft: "入稿下書き",
  ended: "掲載終了",
  unlisted: "未掲載",
} as const;
export const metricNames = {
  impressions: "一覧表示",
  views: "詳細閲覧",
  inquiries: "反響",
  favorites: "お気に入り",
  viewings: "内見依頼",
  offers: "買付",
  documentViews: "図面引合",
  adClicks: "特別広告クリック",
} as const;
export type Medium = keyof typeof media;
export const advertisingPermissions = {
  unknown: "他社広告 未設定",
  allowed: "他社広告 OK",
  denied: "他社広告 NG",
} as const;
export type AdvertisingPermission = keyof typeof advertisingPermissions;
export type PartnerListing = { id: string; company: string; medium: Medium | "other"; url: string };
export type PartnerAdvertising = { permission: AdvertisingPermission; listings: PartnerListing[]; revision: number };
export const emptyAdvertising: PartnerAdvertising = { permission: "unknown", listings: [], revision: 0 };
export function partnerMediumName(medium: PartnerListing["medium"]) {
  return medium === "website" ? "他社HP" : medium === "other" ? "その他" : media[medium].name;
}
export type Metric = keyof typeof metricNames;
export type Source = Medium | "bukkenlink";
export type Counts = Partial<Record<Metric, number>>;
export type ManualReportCounts = Partial<Record<Medium, Counts>>;
export type ListingStatus = keyof typeof listingStatuses;
export interface Listing {
  medium: Medium;
  status: ListingStatus;
  reference: string;
  listing_url: string | null;
  metrics_url: string | null;
  admin_url?: string | null;
  edit_url?: string | null;
  submitted_on?: string | null;
  edited_on?: string | null;
  note?: string | null;
  checked_on: string;
}
export interface Company {
  id: string;
  name: string;
}
export interface BrokerageProperty {
  id: string;
  title: string;
  address: string;
  price: number;
  reins_id: string | null;
  availability_status: string | null;
  listings: Listing[];
  partnerAdvertising?: PartnerAdvertising;
  closed_stage?: string | null;
  mandate_start?: string | null;
  mandate_end?: string | null;
  mandate_kind?: string | null;
  revision?: number;
  tasks?: Task[];
  competition?: Competition;
  prices?: { at: string; before: number; after: number }[];
  files?: Material[];
  last_report_on: string | null;
  next_report_on: string | null;
  reported_through: string | null;
}

/** Local Project Studio handles account-specific navigation on the operator PC. */
export function brokeragePortalJump(
  tenantId: string,
  propertyId: string,
  listing: Listing | undefined,
  purpose: "edit" | "metrics",
) {
  if (tenantId !== "a3485385-a822-4b05-bfa7-887486ecb256" || !listing ||
      !["listed", "configured", "draft"].includes(listing.status)) return null;
  const reference = listing.reference.replace(/-/g, "");
  // Investment HOME'S listings syndicated from Kenbiya share its property ID.
  let medium = listing.medium;
  if (medium === "homes" && /^\d{5,10}$/.test(reference) &&
      listing.listing_url === `https://toushi.homes.co.jp/bukkendetail/index/${reference}/`) {
    medium = "kenbiya";
  }
  if (medium === "homes" ? !/^\d{13}$/.test(reference) :
      medium === "athome" ? !/^\d{11}$/.test(reference) :
      medium === "suumo" ? !/^\d{8}$/.test(reference) :
      medium === "reins" ? !/^\d{12}$/.test(reference) :
      medium === "kenbiya" ? !/^\d{5,10}$/.test(reference) : true) return null;
  const portalPurpose = medium === "kenbiya" && listing.medium === "homes" && purpose === "metrics"
    ? "investmentMetrics" : purpose;
  const params = new URLSearchParams({ tenantId, propertyId, medium, reference, purpose: portalPurpose });
  return "http://127.0.0.1:3015/brokerage-portal?" + params.toString();
}
export interface DailyReading {
  day: string;
  counts: Counts;
  sources: string[];
  received: string;
}
export interface ReportSeries {
  medium: Source;
  reference?: string | null;
  days: { day: string; counts: Counts }[];
  summaries: { metric: Metric; total: number; measured: number; previous: number | null; manual?: true }[];
  automaticSummaries?: ReportSeries["summaries"];
  sources: string[];
  observedAt: string | null;
  channelStatus: ListingStatus | null;
  checkedOn: string | null;
  refresh: "取得済み" | "接続なし" | "取得失敗" | null;
  analysis: string[];
  screenshot?: string;
  screenshotFrom?: string;
  screenshotTo?: string;
}
export interface BrokerageReport {
  id: string;
  period_start: string;
  period_end: string;
  delivered_on: string | null;
  revision?: number;
  snapshot: {
    activity?: Activity;
    form?: ReportForm;
    mandateKind?: string | null;
    competition?: Competition;
    price?: number;
    pdfAt?: string;
    company: string;
    property: string;
    address: string;
    nextReportOn: string | null;
    createdAt: string;
    series: ReportSeries[];
  };
}
export function manualReportCounts(series: ReportSeries[]): ManualReportCounts {
  return Object.fromEntries(series.flatMap((row) => {
    if (row.medium === "bukkenlink") return [];
    const entered = row.summaries.filter((value) => value.manual);
    return entered.length ? [[row.medium, Object.fromEntries(entered.map(({ metric, total }) => [metric, total]))]] : [];
  }));
}

/** Keep the downloaded daily history and its totals so clearing an override restores them. */
export function applyManualReportCounts(series: ReportSeries[], entered: ManualReportCounts): ReportSeries[] {
  const updated = series.map((row) => {
    if (row.medium === "bukkenlink") return row;
    const { automaticSummaries, ...other } = row;
    const automatic = automaticSummaries ?? row.summaries;
    const supplied = Object.entries(entered[row.medium] ?? {}) as [Metric, number][];
    if (!supplied.length) return { ...other, summaries: automatic };
    const summaries = new Map(automatic.map((reading) => [reading.metric, reading]));
    for (const [metric, total] of supplied)
      summaries.set(metric, { metric, total, measured: 0, previous: null, manual: true });
    return { ...other, automaticSummaries: automatic, summaries: [...summaries.values()] };
  });
  for (const medium of Object.keys(entered) as Medium[]) {
    if (updated.some((row) => row.medium === medium)) continue;
    const summaries = (Object.entries(entered[medium] ?? {}) as [Metric, number][]).map(([metric, total]) =>
      ({ metric, total, measured: 0, previous: null, manual: true as const }));
    if (summaries.length) updated.push({
      medium, days: [], summaries, automaticSummaries: [], sources: [], observedAt: null,
      channelStatus: null, checkedOn: null, refresh: null, analysis: [],
    });
  }
  return updated.filter((row) => row.medium === "bukkenlink" || row.days.length || row.channelStatus ||
    row.summaries.length || row.screenshot);
}
export type ManagementData = {
  company: Company;
  properties: BrokerageProperty[];
  shareExpires?: string | null;
  /** 運営画面のみ: 社内共有リンクの発行日時。未発行は null。 */
  staffShareIssued?: string | null;
  /** 社内共有リンクで開いたデータ。この会社に限り運営画面と同じ編集ができる。 */
  staff?: boolean;
};

export const defaultQuestions = {
  sale_reason: "売却理由",
  seller: "売主の属性（個人・業者、家族構成など）",
  neighborhood: "近隣トラブル等",
  notes: "留意点",
  occupancy: "いつから住めるのか",
  handover: "引渡しの条件",
} as const;
export type FaqItem = { id: string; question: string; answer: string };
export type PropertyFaq = { items: FaqItem[]; revision: number };

export type MediaMetricReport = {
  deliveredOn: string;
  from: string;
  to: string;
  series: Pick<ReportSeries, "medium" | "reference" | "summaries">[];
};

export function daysInMetricReport(report: Pick<MediaMetricReport, "from" | "to">) {
  return Math.round((Date.parse(report.to) - Date.parse(report.from)) / 86_400_000) + 1;
}

export function reportMetricTotal(summary: ReportSeries["summaries"][number], days: number) {
  const total = summary.total.toLocaleString("ja-JP");
  if (summary.manual) return `${total}（手入力）`;
  return summary.measured < days ? `${total}（一部取得）` : total;
}

export function reportMediaSeries(report: BrokerageReport) {
  return report.snapshot.series.filter((series): series is ReportSeries & { medium: Medium } => series.medium !== "bukkenlink");
}

export function reportGraphMetrics(series: Pick<ReportSeries, "days">) {
  return (Object.keys(metricNames) as Metric[]).filter((metric) =>
    series.days.some(({ counts }) => counts[metric] !== undefined),
  );
}

export function reportPrMedia(series: ReportSeries[], override?: string | null) {
  if (override != null) return override;
  return series.flatMap(({ medium, channelStatus }) =>
    channelStatus === "listed" && medium !== "reins" && medium !== "bukkenlink" ? [media[medium].name] : [],
  ).join("、");
}

export function metricChange(
  latest: ReportSeries["summaries"][number],
  prior: ReportSeries["summaries"][number],
  latestDays: number,
  priorDays: number,
) {
  if (latestDays < 1 || priorDays < 1 || latest.measured !== latestDays || prior.measured !== priorDays) return null;
  if (prior.total === 0) return latest.total > 0 ? "0から増加" : "±0%";
  const change = ((latest.total / latestDays) / (prior.total / priorDays) - 1) * 100;
  const rounded = Math.round(change * 10) / 10;
  if (!rounded) return change === 0 ? "±0%" : change > 0 ? "0.1%未満の増加" : "0.1%未満の減少";
  return `${rounded > 0 ? "+" : "−"}${Math.abs(rounded).toLocaleString("ja-JP", { maximumFractionDigits: 1 })}%`;
}

export class BrokerageError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export function isMedium(value: unknown): value is Medium {
  return typeof value === "string" && Object.hasOwnProperty.call(media, value);
}

export function japanDay(now = new Date()): string {
  const japanTime = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return japanTime.toISOString().slice(0, 10);
}

export function shiftDay(day: string, offset: number) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function validDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function nextReportStart(lastReport: string | null, reportedThrough: string | null) {
  return reportedThrough && lastReport && reportedThrough < lastReport ? reportedThrough : lastReport;
}

export function reportPeriod(lastReport: string | null, reportedThrough: string | null, initial: unknown, today: string) {
  if (reportedThrough && reportedThrough >= today) throw new BrokerageError("集計できる新しい日付がありません");
  const start = nextReportStart(lastReport, reportedThrough) ?? initial;
  if (!validDay(start)) throw new BrokerageError("初回の集計開始日を入力してください");
  if (start > today) throw new BrokerageError("集計できる新しい日付がありません");
  const length = Math.round((Date.parse(today) - Date.parse(start)) / 86_400_000) + 1;
  if (length > 366) throw new BrokerageError("集計期間は366日以内にしてください");
  return { start, end: today, length, previousStart: shiftDay(start, -length) };
}

export function mediumUrl(medium: Medium, input: unknown) {
  if (input === "" || input == null) return null;
  try {
    if (typeof input !== "string" || input.length > 1800) throw new Error();
    const url = new URL(input.trim());
    const official =
      medium === "website" ||
      media[medium].domains.some((domain) => url.hostname === domain || url.hostname.endsWith("." + domain));
    const fragments = [url.search, url.hash].join("&");
    if (
      !official ||
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      /(?:[?&#]|^)(?:access[_-]?token|session(?:[_-]?id)?|sid|hsid|its|password|token|auth(?:entication)?|key|code|signature)=/i.test(
        decodeURIComponent(fragments),
      )
    ) {
      throw new Error();
    }
    return url.href;
  } catch {
    throw new BrokerageError(`${media[medium].name}のHTTPSリンクを確認してください。認証情報付きのURLは登録できません`);
  }
}

export function normalizeListing(value: Record<string, unknown>, today: string): Listing {
  const { medium, status, reference, checked_on } = value;
  if (!isMedium(medium) || typeof status !== "string" || !Object.hasOwnProperty.call(listingStatuses, status))
    throw new BrokerageError("媒体と掲載状況を確認してください");
  if (typeof reference !== "string" || !/^[\w.\-/:]{0,120}$/.test(reference.trim()))
    throw new BrokerageError("媒体の物件IDを確認してください");
  if (!validDay(checked_on) || checked_on > today) throw new BrokerageError("掲載確認日を確認してください");
  const { note } = value;
  const { submitted_on, edited_on } = value;
  for (const date of [submitted_on, edited_on]) {
    if (date && (!validDay(date) || date > today)) throw new BrokerageError("入稿日と最終編集日を確認してください");
  }
  if (typeof submitted_on === "string" && typeof edited_on === "string" && edited_on && edited_on < submitted_on)
    throw new BrokerageError("最終編集日は入稿日以降を指定してください");
  if (note != null && (typeof note !== "string" || note.trim().length > 500))
    throw new BrokerageError("入稿メモは500文字以内で入力してください");
  return {
    medium,
    status: status as ListingStatus,
    reference: reference.trim(),
    checked_on,
    listing_url: mediumUrl(medium, value.listing_url),
    metrics_url: mediumUrl(medium, value.metrics_url),
    ...(value.admin_url !== undefined ? { admin_url: mediumUrl(medium, value.admin_url) } : {}),
    ...(value.edit_url !== undefined ? { edit_url: mediumUrl(medium, value.edit_url) } : {}),
    ...(submitted_on !== undefined ? { submitted_on: validDay(submitted_on) ? submitted_on : null } : {}),
    ...(edited_on !== undefined ? { edited_on: validDay(edited_on) ? edited_on : null } : {}),
    ...(note !== undefined ? { note: note?.trim() || null } : {}),
  };
}

export function normalizeCounts(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new BrokerageError("指標の形式を確認してください");
  const counts: Counts = {};
  for (const [key, value] of Object.entries(input)) {
    if (!Object.hasOwnProperty.call(metricNames, key)) throw new BrokerageError("対応する指標名を指定してください");
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 1_000_000_000) {
      throw new BrokerageError("指標には0以上の整数を指定してください");
    }
    counts[key as Metric] = value;
  }
  if (!Object.keys(counts).length) throw new BrokerageError("指標を1つ以上指定してください");
  return counts;
}

export function readCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let closed = false;
  const endField = () => {
    row.push(field.trim());
    field = "";
    closed = false;
  };
  const pushRow = () => {
    endField();
    if (row.some(Boolean)) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (char === ",") endField();
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      pushRow();
    } else if (char === '"' && !field && !closed) quoted = true;
    else if (char === '"' || closed) throw new BrokerageError("CSVの引用符を確認してください");
    else field += char;
  }
  if (quoted) throw new BrokerageError("CSVの引用符が閉じられていません");
  pushRow();
  return rows;
}

export const csvHeader = "日付,物件ID,一覧表示,詳細閲覧,反響,お気に入り,内見依頼,買付,図面引合,特別広告クリック";
const metrics = Object.keys(metricNames) as Metric[];

export function importDailyCsv(input: unknown, reference: string, today: string) {
  if (!reference) throw new BrokerageError("先にこの媒体の物件IDを登録してください");
  if (typeof input !== "string" || input.length > 150_000)
    throw new BrokerageError("CSVは150,000文字以内で指定してください");
  const [header, ...rows] = readCsv(input.replace(/^\uFEFF/, ""));
  const dateIndex = header?.indexOf("日付") ?? -1;
  const refIndex = header?.indexOf("物件ID") ?? -1;
  const columns = metrics.map((metric) => [metric, header?.indexOf(metricNames[metric]) ?? -1] as const);
  if (
    !header ||
    new Set(header).size !== header.length ||
    dateIndex < 0 ||
    refIndex < 0 ||
    columns.every(([, index]) => index < 0) ||
    !rows.length ||
    rows.length > 1500
  ) {
    throw new BrokerageError("日付・物件ID・指標を含む日別CSVを1〜1500行で指定してください");
  }
  const days = new Set<string>();
  return rows
    .map((row, index) => {
      const day = row[dateIndex];
      if (row.length !== header.length || row[refIndex] !== reference || !validDay(day) || day > today || days.has(day)) {
        throw new BrokerageError(`CSVの${index + 2}行目の日付・重複・媒体物件IDを確認してください`);
      }
      days.add(day);
      const values: Record<string, number> = {};
      for (const [metric, column] of columns) {
        if (column < 0 || row[column] === "") continue;
        if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(row[column]))
          throw new BrokerageError(`CSVの${index + 2}行目の指標を確認してください`);
        values[metric] = Number(row[column].replaceAll(",", ""));
      }
      return { day, counts: Object.keys(values).length ? normalizeCounts(values) : {} };
    })
    .filter((row) => Object.keys(row.counts).length);
}

export function summarize(
  source: Source,
  readings: DailyReading[],
  period: ReturnType<typeof reportPeriod>,
  listing: Listing | null = null,
  refresh: ReportSeries["refresh"] = null,
): ReportSeries {
  const byDay = new Map(readings.map((row) => [row.day, row]));
  const days = Array.from({ length: period.length }, (_, index) => {
    const day = shiftDay(period.start, index);
    return { day, counts: byDay.get(day)?.counts || {} };
  });
  const summaries: ReportSeries["summaries"] = [];
  const analysis: string[] = [];
  for (const metric of metrics) {
    const measured = days.filter((row) => row.counts[metric] !== undefined);
    if (!measured.length) continue;
    const total = measured.reduce((sum, row) => sum + (row.counts[metric] ?? 0), 0);
    const prior = days.map((_, index) => byDay.get(shiftDay(period.previousStart, index))?.counts[metric]);
    const previous =
      measured.length === period.length && prior.every((value) => value !== undefined)
        ? prior.reduce<number>((sum, value) => sum + (value ?? 0), 0)
        : null;
    summaries.push({ metric, total, measured: measured.length, previous });
    if ((metric === "views" || metric === "inquiries") && previous !== null) {
      const difference = total - previous;
      const direction =
        difference === 0
          ? "横ばいでした"
          : `${Math.abs(difference).toLocaleString("ja-JP")}${difference > 0 ? "増加" : "減少"}しました`;
      analysis.push(`${metricNames[metric]}は直前の同日数と比べて${direction}。`);
    }
  }
  const paired =
    summaries.find((row) => row.metric === "views")?.measured === period.length &&
    summaries.find((row) => row.metric === "inquiries")?.measured === period.length;
  if (paired) {
    const views = summaries.find((row) => row.metric === "views")?.total ?? 0;
    const inquiries = summaries.find((row) => row.metric === "inquiries")?.total ?? 0;
    if (views > 0) analysis.push(`詳細閲覧100回あたりの反響は${((100 * inquiries) / views).toFixed(1)}件でした。`);
  }
  if (!summaries.length) analysis.push("この期間のデータが未取得です。");
  else if (summaries.some((row) => row.measured < period.length))
    analysis.push("未取得日があります。合計は確認できた日の値です。");
  if (summaries.length && (source === "suumo" || source === "homes" || source === "athome")) {
    const absent = (["views", "inquiries"] as const).filter((metric) => !summaries.some((row) => row.metric === metric));
    if (absent.length) analysis.push(`${absent.map((metric) => metricNames[metric]).join("・")}は未取得です。`);
  }
  if (refresh === "取得失敗") analysis.push("更新に失敗したため、保存済みデータを集計しました。");
  const used = readings.filter((row) => row.day >= period.start && row.day <= period.end);
  const sources = Array.from(new Set(used.flatMap((row) => row.sources)));
  const observedAt = used.reduce<string | null>(
    (latest, row) => (latest === null || Date.parse(row.received) > Date.parse(latest) ? row.received : latest),
    null,
  );
  return {
    medium: source,
    days,
    summaries,
    sources,
    observedAt,
    channelStatus: listing?.status ?? null,
    checkedOn: listing?.checked_on ?? null,
    refresh,
    analysis,
  };
}

export const stages = {
  preparing: "媒介準備中",
  available: "公開中",
  reserved: "申込あり",
  negotiating: "商談中",
  contracted: "契約済",
  settled: "決済済",
  closed: "終了",
} as const;
export function currentStage(item: BrokerageProperty) {
  const stage = item.availability_status === "closed" && item.closed_stage ? item.closed_stage : item.availability_status;
  return stage && Object.hasOwnProperty.call(stages, stage) ? (stage as keyof typeof stages) : null;
}
export function isFinishedStage(stage: ReturnType<typeof currentStage>) {
  return stage === "closed" || stage === "contracted" || stage === "settled";
}
export const mandates = ["一般媒介", "専任媒介", "専属専任媒介"];
export const categories = {
  flyer: "販売図面",
  agent: "業者向け物件資料",
  contract: "物件資料一式・契約書作成用",
  competitor: "競合物件資料",
};
export type Material = {
  id: string;
  category: keyof typeof categories;
  name: string;
  link: string | null;
  extension: string | null;
};
export type Task = { text: string; done: boolean; due: string };
export const competitorStatuses = { active: "販売中", ended: "掲載終了", sold: "成約確認済み" };
export type Rival = {
  id: string;
  name: string;
  price: number | null;
  status: keyof typeof competitorStatuses;
  note: string;
  drawingId?: string;
  drawingPrice?: number;
  drawingUnavailable?: "missing" | "request" | "notFound";
  lastActiveOn?: string;
  soldCheckedOn?: string;
  soldBasis?: "reins_missing" | "confirmed";
};
export type Competition = { checked: string; items: Rival[] };
export function rivalDrawing(file: Material, rivalId: string) {
  if (file.category !== "competitor" || file.link || !/^(pdf|png|jpe?g|webp)$/.test(file.extension || "")) return false;
  const number = file.name.match(/^REINS(?:原図|物件概要書)_(\d{12})_/)?.[1];
  return !number || rivalId === "reins-" + number;
}
export function rivalStatusLabel(rival: Rival) {
  return rival.status === "sold" && rival.soldBasis === "reins_missing"
    ? "成約（推定）"
    : competitorStatuses[rival.status];
}
/** Never embed internal documents or retrieval status in the seller's report. */
export function reportCompetition(value?: Competition): Competition | undefined {
  if (!value) return undefined;
  return {
    checked: value.checked,
    items: value.items.map(({ id, name, price, status, note, lastActiveOn, soldCheckedOn, soldBasis }) => ({
      id, name, price, status, note,
      ...(status === "sold" && lastActiveOn ? { lastActiveOn } : {}),
      ...(status === "sold" && soldCheckedOn ? { soldCheckedOn } : {}),
      ...(status === "sold" && soldBasis ? { soldBasis } : {}),
    })),
  };
}
export type SheetPhone = { count: number; days: number; importedAt: string };

export type Activity = {
  comment: string;
  calls: number | null;
  sheetPhone?: SheetPhone;
  emails: number | null;
  tours: number | null;
  partnerInquiryCount?: number | null;
  partnerInquiryNotes?: string;
  inquiryNotes?: string;
  other: string;
  ongoing: string;
};
export const blankActivity: Activity = {
  comment: "", calls: null, emails: null, tours: null, other: "", ongoing: "",
  partnerInquiryCount: null, partnerInquiryNotes: "", inquiryNotes: "",
};
export function yen(value: number) {
  return (value / 10000).toLocaleString("ja-JP", { maximumFractionDigits: 4 }) + "万円";
}

export function propertyPriceLabel(property: BrokerageProperty) {
  return currentStage(property) === "preparing" ? "参考価格 " + yen(property.price) : yen(property.price);
}

export function draftComment(
  series: ReportSeries[],
  current: Competition | undefined,
  previous: Competition | undefined,
  price: number,
  start: string,
  details: { end?: string; calls?: number | null; tours?: number | null; prMedia?: string | null } = {},
) {
  const dayLabel = (day: string) => `${Number(day.slice(5, 7))}月${Number(day.slice(8, 10))}日`;
  const end = details.end;
  let period = "";
  if (validDay(start) && validDay(end)) {
    const acrossYears = start.slice(0, 4) !== end.slice(0, 4);
    const periodDate = (day: string) => (acrossYears ? day.slice(0, 4) + "年" : "") + dayLabel(day);
    period = start === end ? periodDate(start) + "の" : periodDate(start) + "から" + periodDate(end) + "までの";
  }
  const greeting = "いつもお世話になっております。お預かりしている物件の" + period + "販売状況をご報告いたします。";
  const posted = reportPrMedia(series, details.prMedia);
  const reins = series.some(({ medium, channelStatus }) => medium === "reins" && channelStatus === "listed");
  const activity = [
    posted ? `${posted}に掲載し、購入をご検討のお客様に物件をご紹介しております。` : "",
    reins ? "不動産会社向けには、レインズを通じて物件をご紹介しております。" : "",
  ];
  const responses: string[] = [];
  if (details.calls != null) responses.push(details.calls > 0
    ? `確認できた記録では、お電話でのお問い合わせを${details.calls.toLocaleString("ja-JP")}件いただきました。`
    : "確認できた記録では、お電話でのお問い合わせはございませんでした。");
  if (details.tours) responses.push(`現地のご案内は${details.tours.toLocaleString("ja-JP")}件ございました。`);
  const consumerMedia = series.filter(({ medium }) => medium !== "reins" && medium !== "bukkenlink");
  const comparable = consumerMedia.flatMap((row) => row.summaries.filter((entry) =>
    entry.metric === "views" && entry.measured === row.days.length && entry.previous !== null));
  const increased = comparable.some(({ total, previous }) => total > previous!);
  const decreased = comparable.some(({ total, previous }) => total < previous!);
  if (comparable.length) {
    const trend = increased && decreased ? "増えた掲載先と減った掲載先がございました"
      : increased ? "増えております" : decreased ? "減っております" : "同程度で推移しております";
    responses.push("直前の同じ日数と比べられる掲載先では、物件ページの閲覧が" + trend + "。");
  }
  const onlineResponses = consumerMedia.flatMap(({ summaries }) => summaries.filter(({ metric }) => metric === "inquiries"));
  if (onlineResponses.length) {
    responses.push(onlineResponses.some(({ total }) => total > 0)
      ? "掲載先の物件ページからもお問い合わせをいただいております。ご検討状況を確認し、ご案内につなげてまいります。"
      : "確認できた掲載先では、物件ページからのお問い合わせはございませんでした。");
  }
  const market: string[] = [];
  const closing = "引き続き、反響や周辺の販売状況を見ながらご紹介を進め、ご案内やお申し込みに進展がございましたら、私からご連絡いたします。どうぞよろしくお願いいたします。";
  const render = () => [greeting, activity.filter(Boolean).join(""), responses.join(""), market.join("\n"), closing].filter(Boolean).join("\n\n");
  if (!current?.checked || current.checked < start) {
    return render();
  }
  const active = current.items.filter((item) => item.status === "active");
  market.push(active.length ? `${dayLabel(current.checked)}に条件の近い物件を確認したところ、販売中は${active.length}件でした。`
    : `${dayLabel(current.checked)}に確認した範囲では、条件の近い販売中の物件はございませんでした。`);
  const compare = previous?.checked && previous.checked < current.checked ? previous : null;
  for (const item of current.items) {
    const before = compare?.items.find((r) => r.id === item.id);
    if (before?.status === item.status) continue;
    const name = item.name + (item.price ? "（募集価格 " + yen(item.price) + "）" : "");
    if (item.status === "sold" && (!item.soldCheckedOn || item.soldCheckedOn >= start))
      market.push(
        name +
          (item.soldBasis === "reins_missing"
            ? "は掲載が終了しており、成約した可能性が高いと見ております。成約情報が確認できましたら、改めてお伝えいたします。"
            : "は成約を確認いたしました。") +
          (item.soldCheckedOn ? dayLabel(item.soldCheckedOn) + "に確認しております。" : "") +
          (item.price && item.price < price
            ? "お預かりしている物件より募集価格が低く、価格差が購入を後押しした可能性もございます。"
            : ""),
      );
    if (item.status === "ended") market.push(name + "は掲載が終了いたしました。成約については、引き続き確認してまいります。");
    if (compare && item.status === "active") market.push(name + "が新たに販売されていることを確認いたしました。");
  }
  if (compare) {
    const old = compare.items.filter((r) => r.status === "active");
    const delta = active.length - old.length;
    if (delta > 0)
      market.push(
        "前回確認時より販売中の物件が" + delta + "件増えました。写真や紹介文を見直し、お預かりしている物件の特徴が伝わるように進めてまいります。",
      );
    if (delta < 0 && old.every((o) => current.items.some((i) => i.id === o.id)))
      market.push("販売中の物件が前回確認時より" + -delta + "件減りました。条件の近い物件が少なくなっておりますので、この点も意識してご紹介してまいります。");
  }
  return render();
}

export function competitionLines(input: Competition) {
  return input.items.length
    ? input.items.map((r) =>
        [
          r.name, r.price ? yen(r.price) : "募集価格未確認", rivalStatusLabel(r),
          r.status === "sold" && r.lastActiveOn ? "最終販売確認 " + r.lastActiveOn : "",
          r.status === "sold" && r.soldCheckedOn ? "成約確認日 " + r.soldCheckedOn : "",
          r.note,
        ].filter(Boolean).join("　"),
      )
    : ["確認範囲で競合物件はありません。"];
}
