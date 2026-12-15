"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUpRight, BarChart3, CalendarDays, FileText, Upload } from "lucide-react";
import {
  csvHeader, japanDay, listingStatuses, media, nextReportStart,
  type BrokerageProperty, type BrokerageReport, type Listing, type ListingStatus, type Medium,
} from "@/lib/brokerage";
import { BrokerageReportView } from "./BrokerageReportView";
import { brokerageRequest } from "./brokerageClient";

type HistoryItem = Pick<BrokerageReport, "id" | "period_start" | "period_end" | "delivered_on">;
const mediums = Object.keys(media) as Medium[];
const statusColor = { draft: "bg-slate-100 text-slate-600", configured: "bg-sky-50 text-sky-800", listed: "bg-emerald-50 text-emerald-800", ended: "bg-slate-100 text-slate-600", unlisted: "bg-slate-100 text-slate-600", unknown: "bg-amber-50 text-amber-900" };

export function ListingBadge({ listing }: { listing: Listing }) {
  return <span className={`badge shrink-0 ${statusColor[listing.status]}`}>{media[listing.medium].name} · {listingStatuses[listing.status]}</span>;
}

function MediumLinks({ listing }: { listing: Listing }) {
  return <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
    {listing.listing_url && <a className="inline-flex items-center gap-1 font-semibold text-teal-800 hover:underline" href={listing.listing_url} target="_blank" rel="noopener noreferrer">公開ページ<ArrowUpRight className="h-3.5 w-3.5" /></a>}
    {listing.metrics_url && <a className="inline-flex items-center gap-1 font-semibold text-teal-800 hover:underline" href={listing.metrics_url} target="_blank" rel="noopener noreferrer">反響・アクセス<ArrowUpRight className="h-3.5 w-3.5" /></a>}
    {listing.admin_url && <a className="inline-flex items-center gap-1 font-semibold text-teal-800 hover:underline" href={listing.admin_url} target="_blank" rel="noopener noreferrer">入稿画面<ArrowUpRight className="h-3.5 w-3.5" /></a>}
    {!listing.listing_url && !listing.metrics_url && !listing.admin_url && <span className="text-slate-500">リンク未登録</span>}
  </div>;
}

function ListingEditor({ medium, listing, reinsId, busy, onSave, onImport }: {
  medium: Medium; listing?: Listing; reinsId: string | null; busy: boolean;
  onSave: (listing: Listing) => void;
  onImport: (medium: Medium, file: File) => void;
}) {
  const [status, setStatus] = useState<ListingStatus>(listing?.status || "unknown");
  const [reference, setReference] = useState(listing?.reference ?? (medium === "reins" ? reinsId ?? "" : ""));
  const [listingUrl, setListingUrl] = useState(listing?.listing_url ?? "");
  const [adminUrl, setAdminUrl] = useState(listing?.admin_url ?? "");
  const [note, setNote] = useState(listing?.note ?? "");
  const [metricsUrl, setMetricsUrl] = useState(listing?.metrics_url ?? "");
  const [checkedOn, setCheckedOn] = useState(listing?.checked_on || japanDay());
  const dirty = !listing || reference.trim() !== listing.reference;

  return <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={event => {
      event.preventDefault();
      onSave({ medium, status, reference, listing_url: listingUrl, admin_url: adminUrl, metrics_url: metricsUrl, note, checked_on: checkedOn });
    }}>
      <label className="label">掲載状況<select className="input mt-1" aria-label="掲載状況" value={status} onChange={event => setStatus(event.target.value as ListingStatus)}>
        {Object.entries(listingStatuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <label className="label">掲載確認日<input required type="date" max={japanDay()} className="input mt-1" value={checkedOn} onChange={event => setCheckedOn(event.target.value)} /></label>
      <label className="label sm:col-span-2">媒体の物件ID<input className="input mt-1" maxLength={120} value={reference} onChange={event => setReference(event.target.value)} /></label>
      <label className="label">公開ページURL<input className="input mt-1" type="url" placeholder="https://" value={listingUrl} onChange={event => setListingUrl(event.target.value)} /></label>
      <label className="label">入稿画面URL<input className="input mt-1" type="url" placeholder="https://" value={adminUrl} onChange={event => setAdminUrl(event.target.value)} /></label>
      <label className="label">反響・アクセス管理URL<input className="input mt-1" type="url" placeholder="https://" value={metricsUrl} onChange={event => setMetricsUrl(event.target.value)} /></label>
      <label className="label sm:col-span-2">入稿メモ<textarea className="input mt-1" rows={2} maxLength={500} value={note} onChange={event => setNote(event.target.value)} /></label>
      <div className="sm:col-span-2"><button className="btn-secondary" disabled={busy}>媒体情報を保存</button></div>
    </form>
    <div className="mt-4 border-t border-slate-200 pt-4">
      <label className="label"><Upload className="mr-1 inline h-4 w-4" />日別の反響CSVを取り込む
        <input type="file" accept=".csv,text/csv" className="mt-2 block max-w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-teal-100 file:px-3 file:py-2 file:text-teal-900 disabled:opacity-50"
          disabled={busy || dirty || !listing?.reference} onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) onImport(medium, file);
          }} />
      </label>
      <p className="mt-2 text-xs leading-relaxed text-slate-600">物件IDを保存してから、媒体の出力を日別の書式に合わせて取り込みます。空欄は未取得として扱います。</p>
      <a className="mt-1 inline-block text-xs font-semibold text-teal-800 underline" download="brokerage-daily.csv"
        href={`data:text/csv;charset=utf-8,${encodeURIComponent("\uFEFF" + csvHeader + "\r\n")}`}>CSVひな形</a>
    </div>
  </div>;
}

export function BrokeragePropertyPanel({ property, tenantId, token, onRefresh }: {
  property: BrokerageProperty; tenantId: string; token?: string; onRefresh?: () => Promise<void>;
}) {
  const shared = !!token;
  const [medium, setMedium] = useState<Medium>(property.listings[0]?.medium || "reins");
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [report, setReport] = useState<BrokerageReport | null>(null);
  const reportArea = useRef<HTMLDivElement>(null);
  const [last, setLast] = useState(property.last_report_on || "");
  const [next, setNext] = useState(property.next_report_on || "");
  const [start, setStart] = useState("");
  const [actual, setActual] = useState(japanDay());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ error: "", status: "" });
  const listing = property.listings.find(row => row.medium === medium);
  const today = japanDay();
  const initial = !property.last_report_on;
  const startOn = nextReportStart(property.last_report_on, property.reported_through);
  const reportedToday = !!property.reported_through && property.reported_through >= today;

  useEffect(() => {
    if (report?.id) reportArea.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [report?.id]);

  useEffect(() => {
    setLast(property.last_report_on || "");
    setNext(property.next_report_on || "");
  }, [property.last_report_on, property.next_report_on]);

  useEffect(() => {
    const controller = new AbortController();
    void brokerageRequest<{ history: HistoryItem[] }>(token ? "shared-history" : "history", {
      tenantId, propertyId: property.id, token,
    }, controller.signal).then(value => setHistory(value.history)).catch(error => {
      if (!controller.signal.aborted) setMessage({ error: error.message, status: "" });
    }).finally(() => { if (!controller.signal.aborted) setHistoryLoading(false); });
    return () => controller.abort();
  }, [property.id, tenantId, token]);

  function request<T>(action: string, input: Record<string, unknown> = {}) {
    return brokerageRequest<T>(action, { tenantId, propertyId: property.id, token, ...input });
  }

  async function work(task: () => Promise<void>, status = "") {
    setBusy(true);
    setMessage({ error: "", status: "" });
    try {
      await task();
      setMessage({ error: "", status });
    } catch (error) {
      setMessage({ error: error instanceof Error ? error.message : "処理できませんでした", status: "" });
    } finally {
      setBusy(false);
    }
  }

  async function openReport(reportId: string) {
    await work(async () => {
      const result = await request<{ report: BrokerageReport }>(shared ? "shared-report" : "report", { reportId });
      setReport(result.report);
    });
  }

  async function createReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await work(async () => {
      const result = await request<{ report: BrokerageReport }>("create-report", { start });
      setReport(result.report);
      setHistory(items => [result.report, ...items]);
    }, "媒介報告書の下書きを作成しました");
  }

  async function importFile(source: Medium, file: File) {
    setBusy(true);
    setMessage({ error: "", status: "" });
    try {
      if (file.size > 450_000) throw new Error("CSVは450KB以内で指定してください");
      const buffer = await file.arrayBuffer();
      let csv: string;
      try { csv = new TextDecoder("utf-8", { fatal: true }).decode(buffer); }
      catch { csv = new TextDecoder("shift_jis", { fatal: true }).decode(buffer); }
      const result = await request<{ count: number }>("import-metrics", { medium: source, csv, filename: file.name });
      setMessage({ error: "", status: `${result.count}日分の指標を取り込みました` });
    } catch (error) {
      setMessage({ error: error instanceof Error ? error.message : "CSVを取り込めませんでした", status: "" });
    } finally {
      setBusy(false);
    }
  }

  return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6" aria-label={property.title + "の媒介管理"}>
    <div className="brokerage-print-hide flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="text-xl font-bold text-slate-950">{property.title}</h2><p className="mt-1 text-sm text-slate-600">{property.address}</p></div>
    </div>
    <div className="brokerage-print-hide grid gap-5 xl:grid-cols-2">
      <div className="space-y-3">
        <h3 className="flex items-center gap-2 font-bold"><BarChart3 className="h-4 w-4 text-teal-700" />掲載媒体と反響</h3>
        {property.listings.length > 0 ? <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-3">
          {property.listings.map(item => <li key={item.medium} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <div><ListingBadge listing={item} /><p className="mt-1 text-xs text-slate-600">{item.checked_on}確認{item.reference ? ` · ${item.reference}` : ""}</p></div>
            <MediumLinks listing={item} />
            {item.note && <p className="w-full whitespace-pre-wrap text-xs leading-relaxed text-slate-600">{item.note}</p>}
          </li>)}
        </ul> : <p className="text-sm text-slate-500">媒体の掲載状況は未登録です。</p>}
        {!shared && <>
          <label className="label">編集する媒体<select aria-label="編集する媒体" value={medium} onChange={event => setMedium(event.target.value as Medium)} className="input mt-1" disabled={busy}>
            {mediums.map(value => <option key={value} value={value}>{media[value].name}</option>)}
          </select></label>
          <ListingEditor key={medium + JSON.stringify(listing)} listing={listing} medium={medium} reinsId={property.reins_id} busy={busy}
            onSave={draft => void work(async () => { await request("save-listing", { listing: draft }); await onRefresh?.(); }, "媒体情報を保存しました")}
            onImport={(source, file) => void importFile(source, file)} />
        </>}
      </div>
      <div className="space-y-3">
        <h3 className="flex items-center gap-2 font-bold"><CalendarDays className="h-4 w-4 text-teal-700" />媒介報告</h3>
        {shared ? <dl className="grid grid-cols-2 rounded-xl border border-slate-200 p-4 text-sm">
          <div><dt className="text-slate-600">前回の報告日</dt><dd className="mt-1 font-semibold">{property.last_report_on || "未記録"}</dd></div>
          <div><dt className="text-slate-600">次回の報告日</dt><dd className="mt-1 font-semibold">{property.next_report_on || "未定"}</dd></div>
        </dl> : <>
          <form className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-2" onSubmit={event => {
            event.preventDefault();
            void work(async () => { await request("save-dates", { last, next }); await onRefresh?.(); }, "報告日を保存しました");
          }}>
            <label className="label">前回の報告日<input type="date" className="input mt-1" aria-label="前回の報告日" value={last} max={today}
              disabled={!!property.reported_through || busy} onChange={event => setLast(event.target.value)} /></label>
            <label className="label">次回の報告日<input type="date" className="input mt-1" aria-label="次回の報告日" value={next} disabled={busy} onChange={event => setNext(event.target.value)} /></label>
            <div className="sm:col-span-2"><button className="btn-secondary" disabled={busy}>報告日を保存</button></div>
          </form>
          <form className="space-y-3 rounded-xl bg-teal-50 p-4" onSubmit={createReport}>
            {initial ? <label className="label">初回の集計開始日<input required aria-label="初回の集計開始日" type="date" max={today} value={start} className="input mt-1"
              onChange={event => setStart(event.target.value)} /></label> : <p className="text-sm text-teal-950">
                {reportedToday ? "当日分まで報告済みです。次の集計は翌日から作成できます。" : `今回の集計期間　${startOn} 〜 ${today}`}
              </p>}
            <button className="btn-primary" disabled={busy || reportedToday}><FileText className="h-4 w-4" />媒介報告書を作成</button>
          </form>
        </>}
        <div className="rounded-xl border border-slate-200 p-4">
          <h4 className="mb-2 text-sm font-semibold">{shared ? "報告済みの媒介報告書" : "媒介報告書の履歴"}</h4>
          {historyLoading ? <p className="text-sm text-slate-600">読み込み中…</p> : history.length ? <ul className="max-h-56 divide-y divide-slate-100 overflow-auto">
            {history.map(item => <li key={item.id}><button type="button" disabled={busy} onClick={() => void openReport(item.id)}
              className="flex w-full flex-wrap items-center justify-between gap-1 py-2 text-left text-sm hover:text-teal-800">
              <span>{item.period_start} 〜 {item.period_end}</span><span className="text-xs text-slate-500">{item.delivered_on ? `報告 ${item.delivered_on}` : "下書き"}</span>
            </button></li>)}
          </ul> : <p className="text-sm text-slate-600">報告書はまだありません。</p>}
        </div>
      </div>
    </div>
    <div className="brokerage-print-hide" aria-live="polite">
      {busy && <p className="text-sm text-slate-600">処理しています…</p>}
      {message.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{message.error}</p>}
      {message.status && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message.status}</p>}
    </div>
    {report && <div ref={reportArea} className="space-y-4">
      <BrokerageReportView key={report.id} report={report} onClose={() => setReport(null)} />
      {!shared && !report.delivered_on && <form className="brokerage-print-hide flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 p-4" onSubmit={event => {
        event.preventDefault();
        void work(async () => {
          const result = await request<{ report: BrokerageReport }>("deliver-report", { reportId: report.id, actual, next });
          setReport(result.report);
          setHistory(items => items.map(item => item.id === report.id ? result.report : item));
          await onRefresh?.();
        }, "報告実施日を記録しました");
      }}>
        <label className="label">売主へ報告した日<input type="date" className="input mt-1" value={actual} min={report.period_end} max={today} required
          onChange={event => setActual(event.target.value)} /></label>
        <label className="label">次回の報告日<input type="date" className="input mt-1" value={next} onChange={event => setNext(event.target.value)} /></label>
        <button className="btn-secondary mb-1" disabled={busy}>報告済みとして記録</button>
      </form>}
    </div>}
  </section>;
}
