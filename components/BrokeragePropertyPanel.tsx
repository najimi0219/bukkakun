"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUpRight, BarChart3, CalendarDays, FileText, Upload } from "lucide-react";
import {
  csvHeader,
  emptyAdvertising,
  brokeragePortalJump,
  japanDay,
  listingStatuses,
  media,
  nextReportStart,
  propertyPriceLabel,
  type BrokerageProperty,
  type BrokerageReport,
  type Listing,
  type ListingStatus,
  type MediaMetricReport,
  type Medium,
} from "@/lib/brokerage";
import { Mark } from "./BrokerageCard";
import { Materials } from "./BrokerageFiles";
import { CompetitionEditor, Mandate, PropertyTasks } from "./BrokerageNotes";
import { ReportEditor } from "./ReportEditor";
import { BrokerageReportView } from "./BrokerageReportView";
import { BrokerageFaq } from "./BrokerageFaq";
import { BrokerageOperations } from "./BrokerageOperations";
import { BrokerageAdvertising } from "./BrokerageAdvertising";
import { BrokerageMediaMetrics } from "./BrokerageMediaMetrics";
import { brokerageBridgeGrant, brokerageRequest } from "./brokerageClient";
import { collectLocalMetrics } from "@/lib/brokerageMetricBridge";

type HistoryItem = Pick<BrokerageReport, "id" | "period_start" | "period_end" | "delivered_on">;
const mediums: Medium[] = [
  "reins",
  "suumo",
  "homes",
  "athome",
  "kenbiya",
  "rakumachi",
  "realestate",
  "japanproperty",
  "website",
  "yahoo",
];
const portals: Partial<Record<Medium, string>> = {
  reins: "https://system.reins.jp/main/BK/GBK022100",
  suumo: "https://manager.suumo.jp/chukai/login/login",
  homes: "https://manager.homes.co.jp/index.php",
  athome: "https://members.athome.jp/portal",
  kenbiya: "https://www.kenbiya.com/app/exe/compProp",
  rakumachi: "https://www.rakumachi.jp/realtor.php",
  realestate: "https://realestate.co.jp/ja/auth/login",
  japanproperty: "https://www.japan-property.jp/login",
};
const statusColor = {
  draft: "bg-slate-100 text-slate-600",
  configured: "bg-sky-50 text-sky-800",
  listed: "bg-emerald-50 text-emerald-800",
  ended: "bg-slate-100 text-slate-600",
  unlisted: "bg-slate-100 text-slate-600",
  unknown: "bg-amber-50 text-amber-900",
};

export function ListingBadge({ listing }: { listing: Listing }) {
  return (
    <span className={`badge shrink-0 ${statusColor[listing.status]}`}>
      {media[listing.medium].name} · {listingStatuses[listing.status]}
    </span>
  );
}

function PortalActions({ edit, metrics }: { edit: string; metrics: string }) {
  const [notice, setNotice] = useState("");
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  function launch(url: string) {
    stop.current?.();
    const target = new URL(url);
    const nonce = crypto.randomUUID();
    target.hash = nonce;
    const popup = window.open(target.href, "_blank");
    if (!popup) {
      setNotice("このサイトのポップアップを許可するか、下の通常リンクを使ってください。");
      return;
    }
    setNotice("このPCのProject Studioに接続中…");
    const receive = (event: MessageEvent) => {
      if (event.source !== popup || event.origin !== target.origin ||
          event.data?.type !== "brokerage-portal-ready" || event.data.nonce !== nonce) return;
      cleanup();
      setNotice("運営者認証を連携中…");
      void brokerageBridgeGrant(target.searchParams.get("tenantId") || "", "portal", nonce)
        .then(grant => {
          popup.postMessage({ type: "brokerage-portal-open", nonce, grant }, target.origin);
          setNotice("");
        })
        .catch(error => {
          setNotice(error instanceof Error ? error.message : "連携認証に失敗しました。");
          popup.postMessage({ type: "brokerage-portal-error", nonce }, target.origin);
        });
    };
    const timer = setTimeout(() => {
      cleanup();
      setNotice("このPCからの応答がありません。起動直後は少し待って連携タブを再読み込みしてください。別の端末では下の通常リンクを使えます。");
    }, 12000);
    function cleanup() {
      clearTimeout(timer);
      window.removeEventListener("message", receive);
    }
    stop.current = cleanup;
    window.addEventListener("message", receive);
  }
  return <>
    <div className="mt-3 flex flex-wrap gap-2 text-sm font-semibold">
      <button type="button" onClick={() => launch(metrics)} className="inline-flex items-center gap-1 rounded-md bg-teal-800 px-3 py-2 text-white hover:bg-teal-900">
        <BarChart3 className="h-4 w-4" />反響確認 ↗
      </button>
      <button type="button" onClick={() => launch(edit)} className="rounded-md border border-teal-700 bg-white px-3 py-2 text-teal-900 hover:bg-teal-50">
        物件を編集 ↗
      </button>
    </div>
    {notice && <p role="status" className="mt-2 text-xs leading-5 text-amber-900">{notice}</p>}
  </>;
}

function MediumLinks({ listing, autoMetrics }: { listing: Listing; autoMetrics?: string | null }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      {listing.listing_url && (
        <a
          className="inline-flex items-center gap-1 font-semibold text-teal-800 hover:underline"
          href={listing.listing_url}
          target="_blank"
          rel="noopener noreferrer"
        >
          公開ページ
          <ArrowUpRight className="h-3.5 w-3.5" />
        </a>
      )}
      {listing.metrics_url && (
        <a
          className="inline-flex items-center gap-1 font-semibold text-teal-800 hover:underline"
          href={listing.metrics_url}
          target="_blank"
          rel="noopener noreferrer"
        >
          {autoMetrics ? "反響（通常リンク）" : "反響・アクセス"}
          <ArrowUpRight className="h-3.5 w-3.5" />
        </a>
      )}
      {!listing.listing_url && !listing.metrics_url && !listing.admin_url && !autoMetrics && (
        <span className="text-slate-500">リンク未登録</span>
      )}
    </div>
  );
}

function ListingEditor({
  medium,
  listing,
  reinsId,
  busy,
  onSave,
  onImport,
}: {
  medium: Medium;
  listing?: Listing;
  reinsId: string | null;
  busy: boolean;
  onSave: (listing: Listing) => void;
  onImport: (medium: Medium, file: File) => void;
}) {
  const [status, setStatus] = useState<ListingStatus>(listing?.status || "unknown");
  const [reference, setReference] = useState(listing?.reference ?? (medium === "reins" ? (reinsId ?? "") : ""));
  const [listingUrl, setListingUrl] = useState(listing?.listing_url ?? "");
  const [adminUrl, setAdminUrl] = useState(listing?.admin_url ?? "");
  const [edit, setEdit] = useState(listing?.edit_url || "");
  const [submitted, setSubmitted] = useState(listing?.submitted_on || "");
  const [edited, setEdited] = useState(listing?.edited_on || "");
  const [note, setNote] = useState(listing?.note ?? "");
  const [metricsUrl, setMetricsUrl] = useState(listing?.metrics_url ?? "");
  const [checkedOn, setCheckedOn] = useState(listing?.checked_on || japanDay());
  const dirty = !listing || reference.trim() !== listing.reference;

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          onSave({
            medium,
            status,
            reference,
            submitted_on: submitted || null,
            edited_on: edited || null,
            edit_url: edit,
            listing_url: listingUrl,
            admin_url: adminUrl,
            metrics_url: metricsUrl,
            note,
            checked_on: checkedOn,
          });
        }}
      >
        <label className="label">
          掲載状況
          <select
            className="input mt-1"
            aria-label="掲載状況"
            value={status}
            onChange={(event) => setStatus(event.target.value as ListingStatus)}
          >
            {Object.entries(listingStatuses).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="label">
          掲載確認日
          <input
            required
            type="date"
            max={japanDay()}
            className="input mt-1"
            value={checkedOn}
            onChange={(event) => setCheckedOn(event.target.value)}
          />
        </label>
        <label className="label sm:col-span-2">
          媒体の物件ID
          <input
            className="input mt-1"
            maxLength={120}
            value={reference}
            onChange={(event) => setReference(event.target.value)}
          />
        </label>
        <label className="label">
          公開ページURL
          <input
            className="input mt-1"
            type="url"
            placeholder="https://"
            value={listingUrl}
            onChange={(event) => setListingUrl(event.target.value)}
          />
        </label>
        <label className="label">
          入稿画面URL
          <input
            className="input mt-1"
            type="url"
            placeholder="https://"
            value={adminUrl}
            onChange={(event) => setAdminUrl(event.target.value)}
          />
        </label>
        <label className="label">
          反響・アクセス管理URL
          <input
            className="input mt-1"
            type="url"
            placeholder="https://"
            value={metricsUrl}
            onChange={(event) => setMetricsUrl(event.target.value)}
          />
        </label>
        <label className="label">
          物件編集URL
          <input
            className="input mt-1"
            type="url"
            placeholder="https://"
            value={edit}
            onChange={(e) => setEdit(e.target.value)}
          />
        </label>
        <label className="label">
          入稿日
          <input
            type="date"
            className="input mt-1"
            max={japanDay()}
            value={submitted}
            onChange={(e) => setSubmitted(e.target.value)}
          />
        </label>
        <label className="label">
          最終編集日
          <input
            type="date"
            className="input mt-1"
            min={submitted}
            max={japanDay()}
            value={edited}
            onChange={(e) => setEdited(e.target.value)}
          />
        </label>
        <label className="label sm:col-span-2">
          入稿メモ
          <textarea
            className="input mt-1"
            rows={2}
            maxLength={500}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
        <div className="sm:col-span-2">
          <button className="btn-secondary" disabled={busy}>
            媒体情報を保存
          </button>
        </div>
      </form>
      <div className="mt-4 border-t border-slate-200 pt-4">
        <label className="label">
          <Upload className="mr-1 inline h-4 w-4" />
          日別の反響CSVを取り込む
          <input
            type="file"
            accept=".csv,text/csv"
            className="mt-2 block max-w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-teal-100 file:px-3 file:py-2 file:text-teal-900 disabled:opacity-50"
            disabled={busy || dirty || !listing?.reference}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) onImport(medium, file);
            }}
          />
        </label>
        <p className="mt-2 text-xs leading-relaxed text-slate-600">
          物件IDを保存してから、媒体の出力を日別の書式に合わせて取り込みます。空欄は未取得として扱います。
        </p>
        <a
          className="mt-1 inline-block text-xs font-semibold text-teal-800 underline"
          download="brokerage-daily.csv"
          href={`data:text/csv;charset=utf-8,${encodeURIComponent("\uFEFF" + csvHeader + "\r\n")}`}
        >
          CSVひな形
        </a>
      </div>
    </div>
  );
}

export function BrokeragePropertyPanel({
  property,
  tenantId,
  token,
  staff = false,
  onRefresh,
  initialReportId,
}: {
  property: BrokerageProperty;
  tenantId: string;
  token?: string;
  /** 社内共有リンク: 編集は運営画面と同じ。このPCのProject Studioを使う自動ログイン・係数の自動取得は出さない。 */
  staff?: boolean;
  onRefresh?: () => Promise<void>;
  initialReportId?: string;
}) {
  const shared = !!token;
  const [medium, setMedium] = useState<Medium | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [metricReports, setMetricReports] = useState<MediaMetricReport[] | null>(null);
  const [metricsError, setMetricsError] = useState("");
  const [report, setReport] = useState<BrokerageReport | null>(null);
  const reportArea = useRef<HTMLDivElement>(null);
  const [last, setLast] = useState(property.last_report_on || "");
  const [next, setNext] = useState(property.next_report_on || "");
  const [start, setStart] = useState(
    property.mandate_start && property.mandate_start <= japanDay() ? property.mandate_start : "",
  );
  const startEdited = useRef(false);
  const [actual, setActual] = useState(japanDay());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ error: "", status: "" });

  useEffect(() => {
    if (!message.error && !message.status) return;
    const timer = setTimeout(() => setMessage({ error: "", status: "" }), message.error ? 9000 : 3200);
    return () => clearTimeout(timer);
  }, [message]);
  const today = japanDay();
  const initial = !property.last_report_on;
  const startOn = nextReportStart(property.last_report_on, property.reported_through);
  const reportedToday = !!property.reported_through && property.reported_through >= today;

  useEffect(() => {
    if (!initialReportId) return;
    const controller = new AbortController();
    setBusy(true);
    void brokerageRequest<{ report: BrokerageReport }>(shared ? "shared-report" : "report", {
      tenantId, propertyId: property.id, reportId: initialReportId, token,
    }, controller.signal).then(({ report }) => {
      if (!controller.signal.aborted) setReport(report);
    }).catch((failure: Error) => {
      if (!controller.signal.aborted) setMessage({ error: failure.message, status: "" });
    }).finally(() => {
      if (!controller.signal.aborted) setBusy(false);
    });
    return () => controller.abort();
  }, [initialReportId, property.id, shared, tenantId, token]);

  useEffect(() => {
    if (report?.id) reportArea.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [report?.id]);

  useEffect(() => {
    setLast(property.last_report_on || "");
    setNext(property.next_report_on || "");
  }, [property.last_report_on, property.next_report_on]);

  useEffect(() => {
    const controller = new AbortController();
    void brokerageRequest<{ history: HistoryItem[] }>(
      token ? "shared-history" : "history",
      {
        tenantId,
        propertyId: property.id,
        token,
      },
      controller.signal,
    )
      .then((value) => {
        setHistory(value.history);
        if (!token && !property.last_report_on && !startEdited.current) {
          const recentDraft = value.history.find((item) => !item.delivered_on && item.period_end === today);
          if (recentDraft) setStart((current) =>
            !current || current === property.mandate_start ? recentDraft.period_start : current);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) setMessage({ error: error.message, status: "" });
      })
      .finally(() => {
        if (!controller.signal.aborted) setHistoryLoading(false);
      });
    return () => controller.abort();
  }, [property.id, property.last_report_on, property.mandate_start, tenantId, today, token]);

  useEffect(() => {
    const controller = new AbortController();
    setMetricsError("");
    void brokerageRequest<{ reports: MediaMetricReport[] }>(
      token ? "shared-media-metrics" : "media-metrics",
      { tenantId, propertyId: property.id, token },
      controller.signal,
    ).then(({ reports }) => setMetricReports(reports)).catch(() => {
      if (!controller.signal.aborted) setMetricsError("報告済みの係数を読み込めませんでした。");
    });
    return () => controller.abort();
  }, [property.id, property.last_report_on, property.reported_through, tenantId, token]);

  function request<T>(action: string, input: Record<string, unknown> = {}) {
    return brokerageRequest<T>(action, { tenantId, propertyId: property.id, token, ...input });
  }

  async function work(task: () => Promise<void>, status = "") {
    setBusy(true);
    setMessage({ error: "", status: "" });
    try {
      await task();
      setMessage({ error: "", status });
      return true;
    } catch (error) {
      setMessage({ error: error instanceof Error ? error.message : "処理できませんでした", status: "" });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function openReport(reportId: string) {
    await work(async () => {
      const result = await request<{ report: BrokerageReport }>(shared ? "shared-report" : "report", { reportId });
      setPreview(null);
      setReport(result.report);
    });
  }

  const scope = { tenantId, propertyId: property.id };
  const save = (patch: Record<string, unknown>) =>
    work(async () => {
      await request("workspace", { ...patch, revision: property.revision ?? 0 });
      await onRefresh?.();
    }, "保存しました");
  const notes = { property, busy, save };
  const [dirty, setDirty] = useState(false);
  const [collecting, setCollecting] = useState(false);
  const [preview, setPreview] = useState<BrokerageReport | null>(null);
  async function refreshReportMetrics(draft: BrokerageReport) {
    const localMetrics = staff ? undefined : await collectLocalMetrics(tenantId, property, draft.period_start, draft.period_end);
    const result = await request<{ report: BrokerageReport }>("refresh-report-metrics", {
      reportId: draft.id, revision: draft.revision, localMetrics,
    });
    return result.report;
  }
  function closeReport() {
    if (!dirty || confirm("未保存の変更を破棄しますか？")) setReport(null);
  }
  async function generate(metricsOnly: boolean, manual = false) {
    if (dirty) return setMessage({ error: "編集中の下書きを先に保存してください", status: "" });
    await work(
      async () => {
        if (last !== (property.last_report_on || "") || next !== (property.next_report_on || ""))
          throw new Error("変更した報告日を先に保存してください");
        if (!metricsOnly) {
          const existing = history.find((draft) => !draft.delivered_on &&
            draft.period_start === (startOn ?? start) && draft.period_end === today);
          if (existing) {
            setPreview(null);
            if (report?.id === existing.id) {
              reportArea.current?.scrollIntoView({ block: "start", behavior: "smooth" });
            } else {
              const result = await request<{ report: BrokerageReport }>("report", { reportId: existing.id });
              setReport(result.report);
            }
            return;
          }
        }
        let localMetrics: Awaited<ReturnType<typeof collectLocalMetrics>> | undefined;
        if (!staff && !manual) {
          setCollecting(true);
          try { localMetrics = await collectLocalMetrics(tenantId, property, start); }
          finally { setCollecting(false); }
        }
        const result = await request<{ report: BrokerageReport }>(metricsOnly ? "preview-metrics" : "create-report", {
          start,
          manual,
          localMetrics,
        });
        if (metricsOnly) {
          setReport(null);
          setPreview(result.report);
          return;
        }
        setPreview(null);
        setReport(result.report);
        setHistory((items) => [result.report, ...items.filter((item) => item.id !== result.report.id)]);
      },
      metricsOnly ? "指標を集計しました" : "媒介報告書の下書きを開きました",
    );
  }

  async function importFile(source: Medium, file: File) {
    setBusy(true);
    setMessage({ error: "", status: "" });
    try {
      if (file.size > 450_000) throw new Error("CSVは450KB以内で指定してください");
      const buffer = await file.arrayBuffer();
      let csv: string;
      try {
        csv = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
      } catch {
        csv = new TextDecoder("shift_jis", { fatal: true }).decode(buffer);
      }
      const result = await request<{ count: number }>("import-metrics", { medium: source, csv, filename: file.name });
      setMessage({ error: "", status: `${result.count}日分の指標を取り込みました` });
    } catch (error) {
      setMessage({ error: error instanceof Error ? error.message : "CSVを取り込めませんでした", status: "" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6"
      aria-label={property.title + "の媒介管理"}
    >
      <div className="brokerage-print-hide flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-950">{property.title}</h2>
          <p className="mt-1 text-sm text-slate-600">{property.address}</p>
        </div>
      </div>
      <div className="brokerage-print-hide space-y-5">
        {!shared && onRefresh && (
          <div className="grid gap-5 lg:grid-cols-2">
            <Materials scope={scope} files={property.files || []} category="flyer" refresh={onRefresh} />
            <div className="space-y-4 rounded-xl bg-slate-50 p-4">
              <p className="text-xl font-bold">{propertyPriceLabel(property)}</p>
              <Mandate {...notes} />
              <p className="text-xs text-slate-600">販売状況と価格は一覧カードで変更できます。</p>
            </div>
          </div>
        )}
        {!shared && <BrokerageFaq tenantId={tenantId} propertyId={property.id} />}
        {!shared && <BrokerageOperations tenantId={tenantId} propertyId={property.id} partnerListings={property.partnerAdvertising?.listings ?? []} />}
        <h3 className="flex items-center gap-2 font-bold">
          <BarChart3 className="h-4 w-4 text-teal-700" />
          掲載媒体と反響
        </h3>
        <BrokerageAdvertising advertising={property.partnerAdvertising ?? emptyAdvertising}
          tenantId={tenantId} propertyId={property.id} refresh={shared ? undefined : onRefresh} />
        {metricsError && <p role="alert" className="text-xs text-red-800">{metricsError}</p>}
        {metricReports?.length === 0 && (
          <p className="text-xs text-slate-600">媒介報告を記録すると、媒体ごとに前回までの係数が表示されます。</p>
        )}
        <div className="grid items-start gap-2 sm:grid-cols-2">
          {mediums
            .filter((m) => !shared || property.listings.some((l) => l.medium === m))
            .sort(
              (a, b) =>
                Number(property.listings.some((l) => l.medium === b && l.status === "listed")) -
                Number(property.listings.some((l) => l.medium === a && l.status === "listed")),
            )
            .map((m) => {
              const item = property.listings.find((l) => l.medium === m);
              const active = item?.status === "listed",
                url = (active && item?.edit_url) || item?.admin_url || portals[m];
              const local = !shared && !staff;
              const autoEdit = local && brokeragePortalJump(tenantId, property.id, item, "edit");
              const autoMetrics = local ? brokeragePortalJump(tenantId, property.id, item, "metrics") : null;
              const action = active || item?.status === "configured" || item?.status === "draft" ? "物件情報を編集" : "掲載をする";
              return (
                <div
                  key={m}
                  className={
                    "min-w-0 rounded-xl border p-3 " +
                    (medium === m
                      ? "sm:col-span-2 border-teal-600"
                      : active
                        ? "border-teal-200 bg-teal-50/50"
                        : "border-slate-100 bg-slate-50 text-slate-500")
                  }
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={active ? "" : "grayscale opacity-60"}>
                      <Mark medium={m} />
                    </span>
                    <b className="text-sm">{media[m].name}</b>
                    <span className={"badge " + statusColor[item?.status || "unknown"]}>
                      {listingStatuses[item?.status || "unknown"]}
                    </span>
                    {!shared && (
                      <div className="ml-auto flex flex-wrap items-center gap-3 text-xs font-semibold">
                        {url ? (
                          <a className="text-teal-800 hover:underline" href={url} target="_blank" rel="noopener noreferrer">
                            {autoEdit ? "編集（通常リンク）" : action} ↗
                          </a>
                        ) : (
                          <button type="button" onClick={() => setMedium(m)}>
                            {action}・URL設定
                          </button>
                        )}
                        <button
                          type="button"
                          className="rounded border bg-white px-2 py-1"
                          aria-label={media[m].name + "の設定"}
                          onClick={() => setMedium(medium === m ? null : m)}
                        >
                          {medium === m ? "閉じる" : "設定"}
                        </button>
                      </div>
                    )}
                  </div>
                  {item && (
                    <div className="mt-2 space-y-1 text-xs text-slate-600">
                      {active && (
                        <p>
                          入稿 {item.submitted_on || "未記録"}　最終編集 {item.edited_on || "未記録"}
                        </p>
                      )}
                      <p className="break-all">
                        {item.checked_on} 確認　{item.reference}
                      </p>
                      {autoEdit && autoMetrics && <PortalActions edit={autoEdit} metrics={autoMetrics} />}
                      <MediumLinks listing={item} autoMetrics={autoMetrics} />
                      {active && !shared && (!item.metrics_url || !item.listing_url) && (
                        <button type="button" className="text-teal-800 underline" onClick={() => setMedium(m)}>
                          {[!item.listing_url ? "公開URL" : "", !item.metrics_url ? "分析URL" : ""]
                            .filter(Boolean)
                            .join("・")}
                          を登録
                        </button>
                      )}
                      {item.note && <p className="whitespace-pre-wrap break-words">{item.note}</p>}
                    </div>
                  )}
                  {item && metricReports && <BrokerageMediaMetrics medium={m} reports={metricReports} />}
                  {medium === m && !shared && (
                    <div className="mt-3">
                      <ListingEditor
                        key={m + JSON.stringify(item)}
                        listing={item}
                        medium={m}
                        reinsId={property.reins_id}
                        busy={busy}
                        onSave={(draft) =>
                          void work(async () => {
                            await request("save-listing", { listing: draft });
                            await onRefresh?.();
                          }, "媒体情報を保存しました")
                        }
                        onImport={(source, file) => void importFile(source, file)}
                      />
                    </div>
                  )}
                </div>
              );
            })}
        </div>
        {!shared && (
          <p className="text-xs text-slate-600">
            {staff
              ? "社内共有リンクでは媒体の通常リンクを使います。自動ログインと係数の自動取得は運営画面のPCで行います。"
              : "自動ログイン対応の媒体はPC上のProject Studioで対象物件を開きます。通常リンクやその他媒体の個別URLも利用できます。"}
          </p>
        )}
        <h3 className="flex items-center gap-2 font-bold">
          <CalendarDays className="h-4 w-4 text-teal-700" />
          報告日と反響指標
        </h3>
        {shared ? (
          <dl className="grid grid-cols-2 rounded-xl border border-slate-200 p-4 text-sm">
            <div>
              <dt className="text-slate-600">前回の報告日</dt>
              <dd className="mt-1 font-semibold">{property.last_report_on || "未記録"}</dd>
            </div>
            <div>
              <dt className="text-slate-600">次回の報告日</dt>
              <dd className="mt-1 font-semibold">{property.next_report_on || "未定"}</dd>
            </div>
          </dl>
        ) : (
          <>
            <form
              className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-2"
              onSubmit={(event) => {
                event.preventDefault();
                void work(async () => {
                  await request("save-dates", { last, next });
                  await onRefresh?.();
                }, "報告日を保存しました");
              }}
            >
              <label className="label">
                前回の報告日
                <input
                  type="date"
                  className="input mt-1"
                  aria-label="前回の報告日"
                  value={last}
                  max={today}
                  disabled={!!property.reported_through || busy}
                  onChange={(event) => setLast(event.target.value)}
                />
              </label>
              <label className="label">
                次回の報告日
                <input
                  type="date"
                  className="input mt-1"
                  aria-label="次回の報告日"
                  value={next}
                  disabled={busy}
                  onChange={(event) => setNext(event.target.value)}
                />
              </label>
              <div className="sm:col-span-2">
                <button className="btn-secondary" disabled={busy}>
                  報告日を保存
                </button>
              </div>
            </form>
            <form
              className="space-y-3 rounded-xl bg-teal-50 p-4"
              onSubmit={(e) => {
                e.preventDefault();
                void generate(true);
              }}
            >
              {initial ? (
                <label className="label">
                  初回の集計開始日
                  <input
                    required
                    aria-label="初回の集計開始日"
                    type="date"
                    max={today}
                    value={start}
                    className="input mt-1"
                    onChange={(event) => {
                      startEdited.current = true;
                      setStart(event.target.value);
                    }}
                  />
                </label>
              ) : (
                <p className="text-sm text-teal-950">
                  {reportedToday
                    ? "当日分まで報告済みです。次の集計は翌日から作成できます。"
                    : `今回の集計期間　${startOn} 〜 ${today}`}
                </p>
              )}
              <button className="btn-secondary" disabled={busy || reportedToday}>
                最終報告日からの係数取得
              </button>
            </form>
          </>
        )}
      </div>
      {preview && <BrokerageReportView report={preview} onClose={() => setPreview(null)} />}
      {!shared && onRefresh && (
        <div className="brokerage-print-hide space-y-5">
          <div>
            <h3 className="font-bold">物件資料</h3>
            <p className="mt-1 text-xs text-slate-600">
              運営用です。Driveの共有設定は変更されません。契約用の資料と業者向けの資料を分けてください。
            </p>
          </div>
          <div className="grid gap-3 lg:grid-cols-3">
            {(["agent", "contract", "competitor"] as const).map((c) => (
              <Materials key={c} scope={scope} files={property.files || []} category={c} refresh={onRefresh} />
            ))}
          </div>
          <CompetitionEditor {...notes} tenantId={tenantId} />
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-teal-50 p-4">
            <div>
              <h3 className="font-bold">媒介報告書</h3>
              <p className="mt-1 text-xs text-teal-900">
                保存済みの競合情報と最新の反響指標を使い、編集可能な素案を作ります。
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="btn-primary" disabled={busy || reportedToday} onClick={() => void generate(false)}>
                <FileText size={16} />
                媒介報告書を作成
              </button>
              <button className="btn-secondary" disabled={busy || reportedToday} onClick={() => void generate(false, true)}>
                手入力で作成・編集
              </button>
            </div>
          </div>
        </div>
      )}

      <div
        className="brokerage-print-hide fixed bottom-3 left-1/2 z-10 w-max max-w-[90vw] -translate-x-1/2 pointer-events-none shadow-md"
        aria-live="polite"
      >
        {busy && <p className="rounded-lg bg-white p-3 text-sm text-slate-600">{collecting ? "媒体から係数を取得しています…" : "処理しています…"}</p>}
        {message.error && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
            {message.error}
          </p>
        )}
        {message.status && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message.status}</p>}
      </div>
      {report && (
        <div ref={reportArea} className="space-y-4">
          {!shared && !report.delivered_on ? (
            <ReportEditor key={report.id} report={report} scope={scope} onSaved={setReport} onDirty={setDirty}
              onClose={closeReport} canCopyLink={!staff} refreshMetrics={refreshReportMetrics} />
          ) : <BrokerageReportView key={report.id} report={report} onClose={closeReport} />}
          {!shared && !report.delivered_on && (
            <form
              className="brokerage-print-hide flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 p-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (dirty) return;
                void work(async () => {
                  const result = await request<{ report: BrokerageReport }>("deliver-report", {
                    reportId: report.id,
                    actual,
                    next,
                  });
                  setReport(result.report);
                  setHistory((items) => items.map((item) => (item.id === report.id ? result.report : item)));
                  await onRefresh?.();
                }, "報告実施日を記録しました");
              }}
            >
              <label className="label">
                売主へ報告した日
                <input
                  type="date"
                  className="input mt-1"
                  value={actual}
                  min={report.period_end}
                  max={today}
                  required
                  onChange={(event) => setActual(event.target.value)}
                />
              </label>
              <label className="label">
                次回の報告日
                <input type="date" className="input mt-1" value={next} onChange={(event) => setNext(event.target.value)} />
              </label>
              <button className="btn-secondary mb-1" disabled={busy || dirty}>
                報告済みとして記録
              </button>
            </form>
          )}
        </div>
      )}

      <details className="brokerage-print-hide rounded-xl border border-slate-200 p-4">
        <summary className="cursor-pointer font-bold">報告アーカイブ（{history.length}）</summary>
        {historyLoading ? (
          <p className="text-sm text-slate-600">読み込み中…</p>
        ) : history.length ? (
          <ul className="max-h-56 divide-y divide-slate-100 overflow-auto">
            {history.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  disabled={busy || dirty}
                  onClick={() => void openReport(item.id)}
                  className="flex w-full flex-wrap items-center justify-between gap-1 py-2 text-left text-sm hover:text-teal-800"
                >
                  <span>
                    {item.period_start} 〜 {item.period_end}
                  </span>
                  <span className="text-xs text-slate-500">
                    {item.delivered_on ? `報告 ${item.delivered_on}` : "下書き"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-600">報告書はまだありません。</p>
        )}
      </details>
      {!shared && (
        <div className="brokerage-print-hide">
          <PropertyTasks {...notes} />
        </div>
      )}
    </section>
  );
}
