import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  applyManualReportCounts,
  blankActivity,
  draftComment,
  type Material,
  BrokerageError,
  importDailyCsv,
  isMedium,
  japanDay,
  manualReportCounts,
  media,
  normalizeCounts,
  normalizeListing,
  reportPeriod,
  reportCompetition,
  rivalDrawing,
  shiftDay,
  summarize,
  validDay,
  type BrokerageProperty,
  type BrokerageReport,
  type Company,
  type Counts,
  type DailyReading,
  type Listing,
  type ManagementData,
  type MediaMetricReport,
  type Metric,
  type PartnerAdvertising,
  type PropertyFaq,
  type ReportSeries,
} from "./brokerage";

import { activityInput, faqInput, fileInput, graphInputs, manualReportInput, partnerAdvertisingInput, reportFormInput, screenshot, workspacePatch } from "./brokerageInputs";
import { blankReportForm } from "./brokerageReportForm";
import { inquirySheetColumn, inquirySheetHasProperty, inquirySheetTenant, readInquirySheet, sheetPhoneForPeriod, type InquirySheetStatus } from "./brokerageInquirySheet";
import {
  agentComment,
  emptyViewing,
  manualAgentInput,
  operationRevision,
  partnerInquiryActivity,
  viewingInput,
  viewingMethods,
  type AgentInquiry,
  type FormAgentInquiry,
  type ManualAgentInquiry,
  type ViewingDetails,
} from "./brokerageOperations";

type DB = SupabaseClient;
type Row = Record<string, unknown>;
const localMetricsTenant = "a3485385-a822-4b05-bfa7-887486ecb256";
const reportFields = "id,period_start,period_end,delivered_on,revision,snapshot";
const propertyFields = "id,title,address,price,reins_id,availability_status,created_at";
type PropertyRow = Omit<BrokerageProperty, keyof Schedule | "listings" | "partnerAdvertising"> & { created_at: string };
interface Schedule
  extends Pick<
    BrokerageProperty,
    "closed_stage" | "mandate_start" | "mandate_end" | "mandate_kind" | "prices" | "competition" | "tasks" | "revision"
  > {
  last_report_on: string | null;
  next_report_on: string | null;
  reported_through: string | null;
}
const emptySchedule: Schedule = { last_report_on: null, next_report_on: null, reported_through: null };
const sharedDates = "last_report_on,next_report_on,reported_through,closed_stage,mandate_kind,mandate_start,mandate_end";
const scheduleFields = `${sharedDates},prices,tasks,competition,revision` as const;
const sharedListingFields = "medium,status,reference,listing_url,metrics_url,checked_on,submitted_on,edited_on";
const listingFields = `${sharedListingFields},admin_url,edit_url,note` as const;

export function brokerageDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !secret) throw new BrokerageError("媒介管理のデータベース接続が未設定です", 503);
  return createClient(url, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
  });
}

export function id(value: unknown): string {
  if (typeof value !== "string" || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value))
    throw new BrokerageError("会社または物件の指定を確認してください");
  return value.toLowerCase();
}

function checked<T>(result: { data: T; error: { code?: string; message: string } | null }): T {
  if (result.error?.code === "P0001") throw new BrokerageError(result.error.message, 409);
  if (result.error?.code === "PGRST205" || result.error?.code === "PGRST202") {
    throw new BrokerageError("媒介管理テーブルのマイグレーションが必要です", 503);
  }
  if (result.error) throw new BrokerageError("媒介管理データを読み書きできませんでした", 503);
  return result.data;
}

function inquirySheet(db: DB) {
  return db.from("brokerage_inquiry_sheet_snapshots");
}

async function phoneFromSheet(db: DB, tenant: string, property: string, start: string, end: string) {
  if (tenant !== inquirySheetTenant || !inquirySheetHasProperty(property)) return undefined;
  const row = checked(await inquirySheet(db).select(`imported_at,days:readings->${property}`)
    .eq("tenant_id", tenant).maybeSingle<{ imported_at: string; days: Record<string, number> | null }>());
  return row ? { sheetPhone: sheetPhoneForPeriod(row.days ?? undefined, start, end, row.imported_at) } : undefined;
}

async function draftWithSheet(db: DB, tenant: string, property: string, report: BrokerageReport) {
  if (report.delivered_on) return report;
  const phone = await phoneFromSheet(db, tenant, property, report.period_start, report.period_end);
  if (!phone) return report;
  return { ...report, snapshot: { ...report.snapshot, activity: { ...blankActivity, ...report.snapshot.activity, ...phone } } };
}

async function pages<T>(
  range: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
) {
  const results: T[] = [];
  const size = 500;
  for (let from = 0; ; from += size) {
    const chunk = checked(await range(from, from + size - 1)) ?? [];
    results.push(...chunk);
    if (chunk.length < size) return results;
  }
}

export function companies(db: DB) {
  return pages<Company>((from, to) => db.from("tenants").select("id,name").order("name").order("id").range(from, to));
}

async function company(db: DB, tenant: string, includeReportDetails = false): Promise<Company & { address?: string | null; phone?: string | null }> {
  const tenants = db.from("tenants");
  const fields = includeReportDetails ? tenants.select("id,name,address,phone") : tenants.select("id,name");
  const result = checked(await fields.eq("id", tenant).maybeSingle());
  if (!result) throw new BrokerageError("会社が見つかりません", 404);
  return result;
}

/** operator: 運営画面 / staff: 社内共有リンク（この会社だけ運営画面と同じ内容） / company: 会社用閲覧リンク（公開項目のみ） */
type Access = "operator" | "staff" | "company";

export async function companyData(db: DB, tenant: string, access: Access = "operator"): Promise<ManagementData> {
  const shared = access === "company";
  const operator = access === "operator";
  const [owner, properties, schedules, listings, share, staffShare, files, advertising] = await Promise.all([
    company(db, tenant),
    pages<PropertyRow>((from, to) =>
      db
        .from("properties")
        .select(propertyFields)
        .eq("tenant_id", tenant)
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    pages<Schedule & { property_id: string }>((from, to) =>
      db
        .from("brokerage_settings")
        .select(`property_id,${shared ? sharedDates : scheduleFields}`)
        .eq("tenant_id", tenant)
        .order("property_id")
        .range(from, to)
        .overrideTypes<Array<Schedule & { property_id: string }>, { merge: false }>(),
    ),
    pages<Listing & { property_id: string }>((from, to) =>
      db
        .from("brokerage_listings")
        .select(shared ? `property_id,${sharedListingFields}` : `property_id,${listingFields}`)
        .eq("tenant_id", tenant)
        .order("property_id")
        .order("medium")
        .range(from, to)
        .overrideTypes<Array<Listing & { property_id: string }>, { merge: false }>(),
    ),
    operator ? db.from("brokerage_shares").select("expires_at").eq("tenant_id", tenant).maybeSingle() : null,
    operator ? db.from("brokerage_staff_shares").select("issued_at").eq("tenant_id", tenant).maybeSingle() : null,
    shared
      ? []
      : pages<Material & { property_id: string }>((from, to) =>
          db
            .from("brokerage_files")
            .select("property_id,id,name,category,link,extension")
            .eq("tenant_id", tenant)
            .order("created_at", { ascending: false })
            .order("id")
            .range(from, to),
        ),
    pages<PartnerAdvertising & { property_id: string }>((from, to) => db
      .from("brokerage_partner_advertising").select("property_id,permission,listings,revision")
      .eq("tenant_id", tenant).order("property_id").range(from, to)),
  ]);
  const schedulesByProperty = new Map(schedules.map(({ property_id, ...dates }) => [property_id, dates]));
  const advertisingByProperty = new Map(advertising.map(({ property_id, ...data }) => [property_id, data]));
  const listingsByProperty = new Map<string, Listing[]>();
  for (const { property_id, ...listing } of listings) {
    const current = listingsByProperty.get(property_id) ?? [];
    current.push(listing);
    listingsByProperty.set(property_id, current);
  }
  return {
    company: owner,
    properties: properties.filter((property) => !shared || property.availability_status !== "preparing").map(({ created_at, ...property }) => ({
      ...property,
      ...(shared ? {} : { files: files.filter((f) => f.property_id === property.id) }),
      ...(schedulesByProperty.get(property.id) ?? emptySchedule),
      listings: listingsByProperty.get(property.id) ?? [],
      partnerAdvertising: advertisingByProperty.get(property.id),
    })),
    ...(share ? { shareExpires: checked(share)?.expires_at ?? null } : {}),
    ...(staffShare ? { staffShareIssued: checked(staffShare)?.issued_at ?? null } : {}),
    ...(access === "staff" ? { staff: true } : {}),
  };
}

function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function companyFromShare(db: DB, token: unknown) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw new BrokerageError("閲覧リンクが無効です", 404);
  const hash = digest(token);
  const share = checked(
    await db
      .from("brokerage_shares")
      .select("tenant_id")
      .eq("digest", hash)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle(),
  );
  if (share) return { tenant: share.tenant_id as string, staff: false };
  // 会社用リンクに一致しないときだけ社内共有リンクを調べる。
  const staff = checked(await db.from("brokerage_staff_shares").select("tenant_id").eq("digest", hash).maybeSingle());
  if (!staff) throw new BrokerageError("閲覧リンクが無効か期限切れです", 404);
  return { tenant: staff.tenant_id as string, staff: true };
}

export async function manageShare(db: DB, tenant: string, action: string, validFor: unknown) {
  if (action === "revoke-share") {
    checked(await db.from("brokerage_shares").delete().eq("tenant_id", tenant));
    return {};
  }
  if (action === "revoke-staff-share") {
    checked(await db.from("brokerage_staff_shares").delete().eq("tenant_id", tenant));
    return {};
  }
  await company(db, tenant);
  if (action === "issue-staff-share") {
    const token = randomBytes(32).toString("base64url");
    checked(
      await db
        .from("brokerage_staff_shares")
        .upsert({ tenant_id: tenant, digest: digest(token), issued_at: new Date().toISOString() }, { onConflict: "tenant_id" }),
    );
    return { path: "/staff-properties#" + token };
  }
  if (validFor !== 7 && validFor !== 30 && validFor !== 90)
    throw new BrokerageError("閲覧リンクの有効期間を確認してください");
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + validFor * 86_400_000).toISOString();
  checked(
    await db
      .from("brokerage_shares")
      .upsert({ tenant_id: tenant, digest: digest(token), expires_at: expires }, { onConflict: "tenant_id" }),
  );
  return { path: "/company-properties#" + token, expires };
}

async function loadProperty(db: DB, tenant: string, propertyId: string) {
  const [propertyResult, scheduleResult, listingResult] = await Promise.all([
    db.from("properties").select(propertyFields).eq("tenant_id", tenant).eq("id", propertyId).maybeSingle(),
    db.from("brokerage_settings").select(scheduleFields).eq("tenant_id", tenant).eq("property_id", propertyId).maybeSingle(),
    db
      .from("brokerage_listings")
      .select(listingFields)
      .eq("tenant_id", tenant)
      .eq("property_id", propertyId)
      .order("medium"),
  ]);
  const property = checked(propertyResult) as PropertyRow | null;
  if (!property) throw new BrokerageError("この会社の物件が見つかりません", 404);
  return {
    ...property,
    ...((checked(scheduleResult) as Schedule | null) ?? emptySchedule),
    listings: checked(listingResult) as Listing[],
  };
}

function history(db: DB, tenant: string, property: string, shared: boolean) {
  return pages((from, to) => {
    const query = db
      .from("brokerage_reports")
      .select("id,period_start,period_end,delivered_on")
      .eq("tenant_id", tenant)
      .eq("property_id", property);
    if (shared) query.not("delivered_on", "is", null);
    return query.order("created_at", { ascending: false }).order("id").range(from, to);
  });
}

async function recentMetricReports(db: DB, tenant: string, property: string): Promise<MediaMetricReport[]> {
  return checked(await db.rpc("brokerage_recent_metric_reports", {
    target_tenant: tenant,
    target_property: property,
  }));
}

async function propertyFaq(db: DB, tenant: string, property: string): Promise<PropertyFaq> {
  const faq = checked(await db.from("brokerage_faq").select("items,revision")
    .eq("tenant_id", tenant).eq("property_id", property).maybeSingle());
  return faq ?? { items: [], revision: 0 };
}

export async function getReport(
  db: DB,
  tenant: string,
  property: string,
  report: string,
  shared: boolean,
): Promise<BrokerageReport> {
  const query = db
    .from("brokerage_reports")
    .select(reportFields)
    .eq("tenant_id", tenant)
    .eq("property_id", property)
    .eq("id", report);
  if (shared) query.not("delivered_on", "is", null);
  const result = checked(await query.maybeSingle());
  if (!result) throw new BrokerageError("報告書が見つかりません", 404);
  return result as BrokerageReport;
}

async function existingDraft(db: DB, tenant: string, property: string, start: string, end: string) {
  return checked(await db.from("brokerage_reports").select(reportFields)
    .eq("tenant_id", tenant).eq("property_id", property).eq("period_start", start).eq("period_end", end)
    .is("delivered_on", null).order("created_at", { ascending: false }).order("id").limit(1).maybeSingle()
  ) as BrokerageReport | null;
}

async function updateReportDraft(db: DB, tenant: string, property: string, draft: BrokerageReport, snapshot: BrokerageReport["snapshot"]) {
  const result = checked(await db.from("brokerage_reports")
    .update({ snapshot, revision: (draft.revision ?? 0) + 1 })
    .eq("tenant_id", tenant).eq("property_id", property).eq("id", draft.id)
    .eq("revision", draft.revision).is("delivered_on", null).select(reportFields).maybeSingle());
  if (!result) throw new BrokerageError("更新されました。履歴から再度開いてください", 409);
  return result as BrokerageReport;
}

function localMetricAttempts(tenant: string, property: BrokerageProperty, input: unknown) {
  const local = new Map<string, Row>();
  if (input === undefined) return local;
  if (!Array.isArray(input) || input.length > 5) throw new BrokerageError("媒体の係数を確認してください");
  for (const row of input as Row[]) {
    if (tenant !== localMetricsTenant || !row || !isMedium(row.medium) ||
      !["homes", "suumo", "athome", "reins", "kenbiya"].includes(row.medium) || local.has(row.medium) ||
      !property.listings.some(listing => listing.medium === row.medium && listing.reference === row.reference && ["listed", "configured"].includes(listing.status)) ||
      !["取得済み", "取得失敗"].includes(String(row.status))) throw new BrokerageError("対象物件の媒体・物件番号を確認してください");
    local.set(row.medium, row);
  }
  return local;
}

function draftId(tenant: string, property: string, start: string, end: string) {
  const value = createHash("sha256").update(JSON.stringify(["brokerage-report-draft", tenant, property, start, end])).digest("hex");
  return [value.slice(0, 8), value.slice(8, 12), "8" + value.slice(13, 16), "8" + value.slice(17, 20), value.slice(20, 32)].join("-");
}

async function recordDaily(
  db: DB,
  tenant: string,
  property: string,
  listing: Listing,
  entries: { day: string; counts: Counts }[],
  source: string,
  observed: string,
) {
  if (!entries.length) return;
  checked(
    await db.rpc("brokerage_record_daily", {
      target_tenant: tenant,
      target_property: property,
      target_medium: listing.medium,
      target_reference: listing.reference,
      readings: entries.flatMap((row) =>
        Object.entries(row.counts).map(([metric, value]) => ({ day: row.day, metric, value })),
      ),
      source_name: source,
      observed,
    }),
  );
}

async function refreshListing(
  db: DB,
  tenant: string,
  property: string,
  listing: Listing,
  period: ReturnType<typeof reportPeriod>,
  graph: { image?: string },
): Promise<ReportSeries["refresh"]> {
  const config = process.env.BUKKENLINK_METRIC_FEEDS;
  if (!config || !listing.reference || listing.status === "unlisted" || listing.status === "draft") return "接続なし";
  try {
    const feeds = JSON.parse(config) as Record<string, Partial<Record<Listing["medium"], { url: string; token: string }>>>;
    const feed = feeds[tenant]?.[listing.medium];
    if (!feed) return "接続なし";
    const url = new URL(feed.url);
    if (url.protocol !== "https:" || url.username || url.password || !feed.token) throw new Error();
    url.searchParams.set("propertyId", property);
    url.searchParams.set("reference", listing.reference);
    url.searchParams.set("from", period.previousStart);
    url.searchParams.set("reportFrom", period.start);
    url.searchParams.set("to", period.end);
    const observed = new Date().toISOString();
    const response = await fetch(url, {
      headers: { Accept: "application/json", Authorization: "Bearer " + feed.token },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok || !response.body) throw new Error();
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let body = "";
    let size = 0;
    while (true) {
      const read = await reader.read();
      if (read.done) break;
      size += read.value.byteLength;
      if (size > 750_000) {
        await reader.cancel();
        throw new Error();
      }
      body += decoder.decode(read.value, { stream: true });
    }
    const data = JSON.parse(body + decoder.decode());
    if (
      data.tenantId !== tenant ||
      data.propertyId !== property ||
      data.reference !== listing.reference ||
      data.medium !== listing.medium ||
      !Array.isArray(data.days) ||
      data.days.length > 732
    )
      throw new Error();
    const days = new Set<string>();
    const entries = (data.days as Row[]).map((row) => {
      if (!validDay(row.day) || row.day < period.previousStart || row.day > period.end || days.has(row.day))
        throw new Error();
      days.add(row.day);
      return { day: row.day, counts: normalizeCounts(row.counts) };
    });
    await recordDaily(db, tenant, property, listing, entries, media[listing.medium].name + "連携データ", observed);
    if (data.screenshot && data.screenshot.from === period.start && data.screenshot.to === period.end) {
      graph.image = screenshot(data.screenshot.image);
    }
    return "取得済み";
  } catch {
    return "取得失敗";
  }
}

async function readListing(
  db: DB,
  tenant: string,
  property: string,
  listing: Listing,
  period: ReturnType<typeof reportPeriod>,
  local?: Row,
  refreshEnabled = true,
  existing?: ReportSeries,
) {
  const graph: { image?: string; from?: string; to?: string } = {};
  let refresh: ReportSeries["refresh"];
  if (local) {
    refresh = "取得失敗";
    if (local.status === "取得済み") {
      try {
        if (!Array.isArray(local.days) || local.days.length > 732) throw new Error();
        const days = new Set<string>();
        const entries = (local.days as Row[]).map(row => {
          if (!validDay(row.day) || row.day < period.previousStart || row.day > period.end || days.has(row.day)) throw new Error();
          days.add(row.day);
          return { day: row.day, counts: normalizeCounts(row.counts) };
        });
        await recordDaily(db, tenant, property, listing, entries, media[listing.medium].name + " 効果測定画面", new Date().toISOString());
        refresh = "取得済み";
        const image = local.screenshot as Row | undefined;
        if (image && validDay(image.from) && validDay(image.to) && image.from >= period.start && image.to <= period.end && image.from <= image.to) {
          graph.image = screenshot(image.image);
          graph.from = image.from;
          graph.to = image.to;
        }
      } catch {
        graph.image = undefined;
      }
    }
  } else if (refreshEnabled) {
    refresh = await refreshListing(db, tenant, property, listing, period, graph);
  } else {
    refresh = null;
  }
  const rows = listing.reference
    ? await pages<{ day: string; metric: Metric; value: number; source: string; observed_at: string }>((from, to) =>
        db
          .from("brokerage_daily")
          .select("day,metric,value,source,observed_at")
          .eq("tenant_id", tenant)
          .eq("property_id", property)
          .eq("medium", listing.medium)
          .eq("reference", listing.reference)
          .gte("day", period.previousStart)
          .lte("day", period.end)
          .order("day")
          .order("metric")
          .range(from, to),
      )
    : [];
  const byDay = new Map<string, DailyReading>();
  const unknownObserved = "1970-01-01T00:00:00.000Z";
  if (existing) {
    for (const { day, counts } of existing.days) {
      if (day >= period.start && day <= period.end && Object.keys(counts).length) {
        byDay.set(day, { day, counts: { ...counts }, sources: [...existing.sources], received: existing.observedAt ?? unknownObserved });
      }
    }
  }
  for (const row of rows) {
    const day = byDay.get(row.day) ?? { day: row.day, counts: {}, sources: [], received: row.observed_at };
    day.counts[row.metric] = row.value;
    if (!day.sources.includes(row.source)) day.sources.push(row.source);
    if (Date.parse(row.observed_at) > Date.parse(day.received)) day.received = row.observed_at;
    byDay.set(row.day, day);
  }
  const summary = summarize(listing.medium, [...byDay.values()], period, listing, refresh);
  return {
    ...summary,
    channelStatus: existing?.channelStatus ?? summary.channelStatus,
    checkedOn: existing?.checkedOn ?? summary.checkedOn,
    observedAt: summary.observedAt === unknownObserved ? null : summary.observedAt,
    reference: listing.reference,
    screenshot: graph.image ?? existing?.screenshot,
    screenshotFrom: graph.image ? graph.from : existing?.screenshotFrom,
    screenshotTo: graph.image ? graph.to : existing?.screenshotTo,
  };
}

async function internalReadings(db: DB, tenant: string, property: PropertyRow, period: ReturnType<typeof reportPeriod>) {
  const captured = new Date().toISOString();
  const rows = await pages<{ created_at: string; kind: string }>((from, to) =>
    db
      .from("inquiries")
      .select("created_at,kind")
      .eq("tenant_id", tenant)
      .eq("property_id", property.id)
      .gte("created_at", period.previousStart + "T00:00:00+09:00")
      .lte("created_at", captured)
      .order("created_at")
      .order("id")
      .range(from, to),
  );
  const data = new Map<string, DailyReading>();
  const created = japanDay(new Date(property.created_at));
  for (let day = period.previousStart; day <= period.end; day = shiftDay(day, 1)) {
    if (day >= created)
      data.set(day, {
        day,
        counts: { inquiries: 0, viewings: 0, offers: 0 },
        sources: ["BukkenLinkの問い合わせ記録"],
        received: captured,
      });
  }
  for (const row of rows) {
    const day = data.get(japanDay(new Date(row.created_at)));
    if (!day) continue;
    day.counts.inquiries = (day.counts.inquiries ?? 0) + 1;
    if (row.kind === "viewing") day.counts.viewings = (day.counts.viewings ?? 0) + 1;
    if (row.kind === "offer") day.counts.offers = (day.counts.offers ?? 0) + 1;
  }
  return summarize("bukkenlink", [...data.values()], period);
}

function readDate(value: unknown) {
  if (value === null || value === "") return null;
  if (!validDay(value)) throw new BrokerageError("報告日を確認してください");
  return value;
}

async function propertyOperations(db: DB, tenant: string, property: string) {
  const [savedViewing, forms, notes] = await Promise.all([
    db.from("brokerage_viewing").select("details,revision").eq("tenant_id", tenant).eq("property_id", property)
      .maybeSingle().overrideTypes<{ details: ViewingDetails; revision: number } | null>(),
    pages<FormAgentInquiry>((from, to) => db.from("inquiries")
      .select("id,company_name,contact_name,email,phone,message,status,created_at,kind,viewing_preferred_at,viewing_method")
      .eq("tenant_id", tenant).eq("property_id", property).order("created_at", { ascending: false }).order("id").range(from, to)),
    pages<{ id: string; manual: ManualAgentInquiry | null; comment: string; revision: number }>((from, to) =>
      db.from("brokerage_agent_notes").select("id,manual,comment,revision")
        .eq("tenant_id", tenant).eq("property_id", property).order("id").range(from, to)),
  ]);
  let viewing = checked(savedViewing);
  if (!viewing) {
    const legacy = checked(await db.from("properties").select("viewing_methods").eq("tenant_id", tenant).eq("id", property).single());
    const configured = Array.isArray(legacy?.viewing_methods) ? legacy.viewing_methods as unknown[] : [];
    const methods = configured.filter((method): method is keyof typeof viewingMethods =>
      typeof method === "string" && Object.hasOwn(viewingMethods, method));
    viewing = { details: { ...emptyViewing, methods: [...new Set(methods)] }, revision: 0 };
  }

  const annotations = new Map(notes.filter((row) => !row.manual).map((row) => [row.id, row]));
  const inquiries: AgentInquiry[] = forms.map((details) => ({
    id: details.id, source: "form", details,
    comment: annotations.get(details.id)?.comment ?? "",
    revision: annotations.get(details.id)?.revision ?? 0,
  }));
  for (const { id, manual, comment, revision } of notes) {
    if (manual) inquiries.push({ id, source: "manual", details: manual, comment, revision });
  }
  return { viewing, inquiries };
}

async function saveOperationsRow(
  db: DB,
  table: "brokerage_viewing" | "brokerage_agent_notes" | "brokerage_partner_advertising",
  scope: { tenant_id: string; property_id: string; id?: string },
  updates: Row,
  expected: number,
  source?: "form" | "manual",
) {
  const values = { ...updates, revision: expected + 1 };
  const conflict = () => new BrokerageError("別の操作で更新されました。物件を開き直してから編集してください", 409);
  if (expected === 0) {
    const result = await db.from(table).insert({ ...scope, ...values });
    if (result.error?.code === "23505") throw conflict();
    checked(result);
  } else {
    let query = db.from(table).update(values).match(scope).eq("revision", expected);
    if (source === "form") query = query.eq("inquiry_id", scope.id!);
    if (source === "manual") query = query.is("inquiry_id", null);
    const row = checked(await query.select("revision").maybeSingle());
    if (!row) throw conflict();
  }
  return values.revision;
}

export async function propertyAction(db: DB, tenant: string, body: Row) {
  const property = await loadProperty(db, tenant, id(body.propertyId));
  const today = japanDay();
  switch (body.action) {
    case "inquiry-sheet-status": {
      if (tenant !== inquirySheetTenant) throw new BrokerageError("問い合わせ数集計シートが未設定です", 404);
      const row = checked(await inquirySheet(db).select(`imported_at,column:property_columns->>${property.id}`)
        .eq("tenant_id", tenant).maybeSingle<{ imported_at: string; column: string | null }>());
      return { importedAt: row?.imported_at ?? null, column: row ? row.column : inquirySheetColumn(property.id) } satisfies InquirySheetStatus;
    }
    case "import-inquiry-sheet": {
      if (tenant !== inquirySheetTenant) throw new BrokerageError("問い合わせ数集計シートが未設定です", 404);
      const { readings, propertyColumns } = readInquirySheet(body.csv, today);
      const importedAt = new Date().toISOString();
      checked(await inquirySheet(db).upsert({ tenant_id: tenant, imported_at: importedAt, readings, property_columns: propertyColumns }));
      return { importedAt, column: propertyColumns[property.id] ?? null } satisfies InquirySheetStatus;
    }
    case "save-partner-advertising": {
      const advertising = partnerAdvertisingInput(body.advertising);
      const revision = await saveOperationsRow(db, "brokerage_partner_advertising",
        { tenant_id: tenant, property_id: property.id }, advertising, operationRevision(body.revision));
      return { advertising: { ...advertising, revision } satisfies PartnerAdvertising };
    }
    case "property-operations":
      return propertyOperations(db, tenant, property.id);
    case "save-viewing-operations": {
      const details = viewingInput(body.details);
      const revision = await saveOperationsRow(db, "brokerage_viewing", { tenant_id: tenant, property_id: property.id },
        { details }, operationRevision(body.revision));
      return { viewing: { details, revision } };
    }
    case "save-agent-inquiry": {
      const inquiryId = id(body.inquiryId);
      const scope = { tenant_id: tenant, property_id: property.id, id: inquiryId };
      const expected = operationRevision(body.revision);
      const comment = agentComment(body.comment);
      if (body.source === "manual") {
        const details = manualAgentInput(body.details, today);
        const revision = await saveOperationsRow(db, "brokerage_agent_notes", scope, { manual: details, comment }, expected, "manual");
        return { entry: { source: "manual", id: inquiryId, details, comment, revision } satisfies AgentInquiry };
      }
      if (body.source !== "form") throw new BrokerageError("問い合わせの受付経路を確認してください");
      const details: FormAgentInquiry | null = checked(await db.from("inquiries")
        .select("id,company_name,contact_name,email,phone,message,status,created_at,kind,viewing_preferred_at,viewing_method")
        .eq("tenant_id", tenant).eq("property_id", property.id).eq("id", inquiryId).maybeSingle());
      if (!details) throw new BrokerageError("この物件の問い合わせが見つかりません", 404);
      const revision = await saveOperationsRow(db, "brokerage_agent_notes", scope, { inquiry_id: inquiryId, comment }, expected, "form");
      return { entry: { source: "form", id: inquiryId, details, comment, revision } satisfies AgentInquiry };
    }
    case "faq":
      return { faq: await propertyFaq(db, tenant, property.id) };
    case "save-faq": {
      if (!Number.isSafeInteger(body.revision) || (body.revision as number) < 0 || (body.revision as number) >= 2147483647)
        throw new BrokerageError("Q&Aを開き直してください");
      const items = faqInput(body.items);
      const revision = checked(await db.rpc("brokerage_save_faq", {
        target_tenant: tenant,
        target_property: property.id,
        expected: body.revision,
        entries: items,
      }));
      return { faq: { items, revision } };
    }
    case "media-metrics":
      return { reports: await recentMetricReports(db, tenant, property.id) };
    case "workspace": {
      const patch = workspacePatch(body, today);
      const linked = (patch.competition?.items ?? []).flatMap(r =>
        "drawingId" in r ? [{ id: r.id, drawingId: id(r.drawingId) }] : []);
      if (linked.length) {
        const files = checked(await db.from("brokerage_files").select("id,name,category,extension,link")
          .eq("tenant_id", tenant).eq("property_id", property.id).eq("category", "competitor")
          .in("id", linked.map(r => r.drawingId))) as Material[];
        if (linked.some(r => !files.some(f => f.id === r.drawingId && rivalDrawing(f, r.id)))) {
          throw new BrokerageError("この物件の競合物件資料から対応する図面を選んでください");
        }
      }
      checked(
        await db.rpc("brokerage_update_workspace", {
          target_tenant: tenant,
          target_property: property.id,
          expected: body.revision,
          patch,
        }),
      );
      return {};
    }
    case "material-link":
    case "material-start":
    case "material-finish":
    case "material-open":
    case "material-remove":
      return materialAction(db, tenant, property.id, body);
    case "save-listing": {
      const input = body.listing;
      const listing = normalizeListing(input && typeof input === "object" ? (input as Row) : {}, today);
      checked(
        await db
          .from("brokerage_listings")
          .upsert({ tenant_id: tenant, property_id: property.id, ...listing }, { onConflict: "property_id,medium" }),
      );
      return { listing };
    }
    case "import-metrics": {
      if (!isMedium(body.medium)) throw new BrokerageError("媒体を確認してください");
      const listing = property.listings.find((row) => row.medium === body.medium);
      if (!listing) throw new BrokerageError("先に媒体を登録してください");
      const rows = importDailyCsv(body.csv, listing.reference, today);
      if (!rows.length) throw new BrokerageError("CSVに取込対象の数値がありません");
      const filename = typeof body.filename === "string" ? body.filename.replace(/[\x00-\x1f\x7f]/g, "").slice(0, 120) : "";
      await recordDaily(
        db,
        tenant,
        property.id,
        listing,
        rows,
        filename ? "CSV " + filename : "CSV取込",
        new Date().toISOString(),
      );
      return { count: rows.length };
    }
    case "save-dates": {
      const last = readDate(body.last);
      const next = readDate(body.next);
      if ((last && last > today) || (last && next && next <= last))
        throw new BrokerageError("前回実施日と次回予定日を確認してください");
      checked(
        await db.rpc("brokerage_save_dates", {
          target_tenant: tenant,
          target_property: property.id,
          actual: last,
          next_date: next,
        }),
      );
      return {};
    }
    case "save-report":
    case "refresh-report-metrics": {
      const draft = await getReport(db, tenant, property.id, id(body.reportId), false);
      if (draft.delivered_on || draft.revision !== body.revision)
        throw new BrokerageError("報告済みまたは別の編集があるため、履歴を開き直してください", 409);
      if (body.action === "refresh-report-metrics") {
        if (draft.period_end > today) throw new BrokerageError("集計期間を確認してください");
        const period = reportPeriod(null, null, draft.period_start, draft.period_end);
        const local = localMetricAttempts(tenant, property, body.localMetrics);
        const original = new Map(draft.snapshot.series.map((row) => [row.medium, row]));
        const refreshed = await Promise.all(property.listings.flatMap((listing) => {
          const old = original.get(listing.medium);
          if (!["listed", "configured"].includes(listing.status) || old?.reference && old.reference !== listing.reference) return [];
          return [readListing(db, tenant, property.id, listing, period, local.get(listing.medium), true, old)];
        }));
        for (const row of refreshed) original.set(row.medium, row);
        const series = applyManualReportCounts([...original.values()], manualReportCounts(draft.snapshot.series));
        const updated = await updateReportDraft(db, tenant, property.id, draft, { ...draft.snapshot, series });
        return { report: await draftWithSheet(db, tenant, property.id, updated) };
      }
      const changes = graphInputs(body.graphs);
      const series = draft.snapshot.series.map((row) =>
        row.medium !== "bukkenlink" && changes[row.medium] !== undefined
          ? { ...row, screenshot: changes[row.medium] ?? undefined, screenshotFrom: changes[row.medium] === row.screenshot ? row.screenshotFrom : undefined, screenshotTo: changes[row.medium] === row.screenshot ? row.screenshotTo : undefined }
          : row,
      );
      const phone = await phoneFromSheet(db, tenant, property.id, draft.period_start, draft.period_end);
      const snapshot = {
        ...draft.snapshot,
        activity: { ...activityInput(body.activity), sheetPhone: draft.snapshot.activity?.sheetPhone, ...phone },
        form: body.form === undefined ? draft.snapshot.form : reportFormInput(body.form, today),
        pdfAt: body.pdf ? new Date().toISOString() : undefined,
        series: body.manualCounts === undefined ? series : applyManualReportCounts(series, manualReportInput(body.manualCounts)),
      };
      return { report: await updateReportDraft(db, tenant, property.id, draft, snapshot) };
    }
    case "preview-metrics":
    case "create-report": {
      const period = reportPeriod(property.last_report_on, property.reported_through, body.start, today);
      const draftOnly = body.action === "create-report" && body.manual === true;
      const draft = body.action === "create-report" ? await existingDraft(db, tenant, property.id, period.start, period.end) : null;
      if (draft) return { report: await draftWithSheet(db, tenant, property.id, draft), reused: true };
      const local = localMetricAttempts(tenant, property, body.localMetrics);
      const [owner, internal, partnerInquiries, phone, ...series] = await Promise.all([
        company(db, tenant, body.action === "create-report"),
        internalReadings(db, tenant, property, period),
        body.action === "preview-metrics" ? [] : pages<{ manual: ManualAgentInquiry }>((from, to) => db
          .from("brokerage_agent_notes").select("manual").eq("tenant_id", tenant).eq("property_id", property.id)
          .is("inquiry_id", null).not("manual->partnerListing", "is", null)
          .gte("manual->>receivedOn", period.start).lte("manual->>receivedOn", period.end).order("id").range(from, to)),
        phoneFromSheet(db, tenant, property.id, period.start, period.end),
        ...property.listings.map((listing) => readListing(db, tenant, property.id, listing, period, local.get(listing.medium), !draftOnly)),
      ]);
      const history = await db
          .from("brokerage_reports")
          .select("snapshot")
          .eq("tenant_id", tenant)
          .eq("property_id", property.id)
          .not("delivered_on", "is", null)
          .order("delivered_on", { ascending: false })
          .order("created_at", { ascending: false })
          .order("id")
          .limit(1)
          .maybeSingle();
      const latest = checked(history)?.snapshot as BrokerageReport["snapshot"] | undefined;
      const priorForm = latest?.form;
      const reins = property.listings.find((listing) => listing.medium === "reins");
      const registryNumber = reins?.reference || property.reins_id || priorForm?.registryNumber || "";
      const sameRegistration = priorForm && registryNumber === priorForm.registryNumber;
      const confirmedRegistration = reins?.status === "listed" || reins?.status === "ended";
      const snapshot: BrokerageReport["snapshot"] = {
        competition: reportCompetition(property.competition),
        price: property.price,
        mandateKind: property.mandate_kind,
        ...(body.action === "create-report" ? {
          form: {
            ...blankReportForm,
            number: priorForm?.number != null ? priorForm.number + 1 : property.last_report_on || latest ? null : 1,
            recipient: priorForm?.recipient ?? "",
            companyAddress: priorForm?.companyAddress || owner.address || "",
            representative: priorForm?.representative ?? "",
            agent: priorForm?.agent ?? "",
            phone: priorForm?.phone || owner.phone || "",
            registryName: sameRegistration ? priorForm.registryName : "",
            registryDate: (sameRegistration && priorForm.registryDate) || (confirmedRegistration && reins?.submitted_on) || "",
            registryNumber,
          },
        } : {}),
        activity: {
          ...blankActivity,
          ...phone,
          ...partnerInquiryActivity(partnerInquiries.map(({ manual }) => manual)),
          ongoing: latest?.activity?.ongoing || "",
          comment: draftComment(
            [...series, internal],
            property.competition,
            latest?.competition,
            property.price,
            period.start,
            { end: period.end, calls: phone?.sheetPhone?.count },
          ),
        },
        company: owner.name,
        property: property.title,
        address: property.address,
        nextReportOn: property.next_report_on,
        createdAt: new Date().toISOString(),
        series: [...series, internal],
      };
      if (body.action === "preview-metrics")
        return {
          report: { id: "preview", period_start: period.start, period_end: period.end, delivered_on: null, snapshot },
        };
      const inserted = await db
          .from("brokerage_reports")
          .insert({
            id: draftId(tenant, property.id, period.start, period.end),
            tenant_id: tenant,
            property_id: property.id,
            period_start: period.start,
            period_end: period.end,
            base_report_on: property.last_report_on,
            base_reported_through: property.reported_through,
            snapshot,
          })
          .select(reportFields)
          .single();
      if (inserted.error?.code === "23505") {
        const concurrent = await existingDraft(db, tenant, property.id, period.start, period.end);
        if (concurrent) return { report: await draftWithSheet(db, tenant, property.id, concurrent), reused: true };
      }
      return { report: checked(inserted) as BrokerageReport };
    }
    case "deliver-report": {
      const reportId = id(body.reportId);
      const actual = readDate(body.actual);
      const next = readDate(body.next);
      if (!actual || actual > today || (next && next <= actual))
        throw new BrokerageError("実施日と次回報告日を確認してください");
      await getReport(db, tenant, property.id, reportId, false);
      checked(
        await db.rpc("brokerage_deliver_report", {
          target_tenant: tenant,
          target_property: property.id,
          target_report: reportId,
          actual,
          next_date: next,
        }),
      );
      return { report: await getReport(db, tenant, property.id, reportId, false) };
    }
    case "history":
      return { history: await history(db, tenant, property.id, false) };
    case "report": {
      const report = await getReport(db, tenant, property.id, id(body.reportId), false);
      return { report: await draftWithSheet(db, tenant, property.id, report) };
    }
    default:
      throw new BrokerageError("媒介管理の操作を確認してください");
  }
}

export async function sharedData(db: DB, body: Row) {
  const { tenant, staff } = await companyFromShare(db, body.token);
  if (staff) {
    // 社内共有リンク: リンクの会社に限り、運営画面と同じ閲覧・編集ができる。
    // 会社はリンクから決め、要求の tenantId は使わない。リンクの発行・失効と他社の操作は運営画面だけ。
    if (body.action === "shared" || body.action === "company") return { data: await companyData(db, tenant, "staff") };
    return propertyAction(db, tenant, body);
  }
  if (body.action === "shared") return { data: await companyData(db, tenant, "company") };

  const property = id(body.propertyId);
  const available = checked(await db.from("properties").select("availability_status")
    .eq("tenant_id", tenant).eq("id", property).maybeSingle());
  const visible = available && available.availability_status !== "preparing";
  switch (body.action) {
    case "shared-history":
      return { history: visible ? await history(db, tenant, property, true) : [] };
    case "shared-media-metrics":
      return { reports: visible ? await recentMetricReports(db, tenant, property) : [] };
    case "shared-report":
      if (!visible) throw new BrokerageError("報告書が見つかりません", 404);
      return { report: await getReport(db, tenant, property, id(body.reportId), true) };
    default:
      throw new BrokerageError("閲覧操作を確認してください");
  }
}

async function materialAction(db: DB, tenant: string, property: string, body: Row) {
  const bucket = db.storage.from("brokerage-private");
  const files = () => db.from("brokerage_files");
  const prefix = tenant + "/" + property + "/";
  if (body.action === "material-open" || body.action === "material-remove") {
    const file = checked(
      await files()
        .select("id,extension,category")
        .eq("tenant_id", tenant)
        .eq("property_id", property)
        .eq("id", id(body.fileId))
        .maybeSingle(),
    );
    if (!file) throw new BrokerageError("資料が見つかりません", 404);
    const path = prefix + file.id + "." + file.extension;
    if (body.action === "material-remove") {
      if (file.extension) {
        const removed = await bucket.remove(["flyer", "competitor"].includes(file.category) ? [path, path + ".thumb.jpg"] : [path]);
        if (removed.error) throw new BrokerageError("ファイルを削除できませんでした");
      }
      checked(await files().delete().eq("tenant_id", tenant).eq("property_id", property).eq("id", file.id));
      return {};
    }
    if (!file.extension) throw new BrokerageError("ファイルがありません");
    const url = await bucket.createSignedUrl(body.thumb && ["flyer", "competitor"].includes(file.category) ? path + ".thumb.jpg" : path, 180);
    if (!url.data) throw new BrokerageError("資料を開けませんでした");
    return { url: url.data.signedUrl };
  }
  const input = fileInput(body, body.action === "material-link");
  const fileId = body.action === "material-finish" ? id(body.fileId) : randomUUID();
  if (input.extension) {
    const path = prefix + fileId + "." + input.extension;
    const preview = input.category === "flyer" || (input.category === "competitor" && body.preview === true && /^(pdf|png|jpe?g|webp)$/.test(input.extension));
    const paths = preview ? [path, path + ".thumb.jpg"] : [path];
    if (body.action === "material-start") {
      const urls = await Promise.all(
        paths.map(async (p) => {
          const result = await bucket.createSignedUploadUrl(p);
          if (!result.data) throw new BrokerageError("アップロードの準備に失敗しました");
          return result.data.signedUrl;
        }),
      );
      return { fileId, urls };
    }
    for (const p of paths) if (!(await bucket.exists(p)).data) throw new BrokerageError("アップロードを確認できません");
  }
  checked(await files().insert({ ...input, id: fileId, tenant_id: tenant, property_id: property }));
  return {};
}
