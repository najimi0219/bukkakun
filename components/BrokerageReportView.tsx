"use client";

import { useState, type ReactNode } from "react";
import { Printer } from "lucide-react";
import {
  competitionLines,
  reportGraphMetrics,
  daysInMetricReport,
  japanDay,
  listingStatuses,
  media,
  metricNames,
  reportMediaSeries,
  reportMetricTotal,
  reportPrMedia,
  type Activity,
  type BrokerageReport,
  type Metric,
  type Medium,
  type ReportSeries,
} from "@/lib/brokerage";
import { blankReportForm, type ReportForm } from "@/lib/brokerageReportForm";
import { reportMediaMetricLabel, reportMediaMetrics } from "./ReportMediaInputs";
import { ReportNumberInput } from "./ReportNumberInput";
import { ReportSalesActivity } from "./ReportSalesActivity";

type ReportEditing = {
  activity: Activity;
  form: ReportForm;
  onActivity: (value: Activity) => void;
  onForm: (value: ReportForm) => void;
  onMetric: (medium: Medium, metric: Metric, value: number | null) => void;
  actions: ReactNode;
  settings: ReactNode;
  extraMedia: ReactNode;
  writeSellerComment: () => void;
};

const inquiryCounts = [
  ["calls", "電話反響合計"], ["emails", "個別メール数"], ["tours", "案内数"],
  ["partnerInquiryCount", "他社掲載経由の問い合わせ件数"],
] as const;
const inquiryBreakdown = [["customerCalls", "顧客電話"], ["agentCalls", "業者電話"]] as const;

function MetricGraph({ series }: { series: ReportSeries }) {
  const choices = reportGraphMetrics(series);
  const initial = choices.includes("views") ? "views" : choices[0];
  const [selected, setMetric] = useState<Metric | undefined>(initial);
  const metric = selected && choices.includes(selected) ? selected : initial;
  if (!metric) return series.channelStatus === "listed" && !series.screenshot
    ? <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">日別データ未取得</p>
    : null;
  const max = Math.max(1, ...series.days.map((row) => row.counts[metric] ?? 0));
  return (
    <details open={series.channelStatus === "listed"} className="brokerage-print-hide mt-4 rounded-lg border border-slate-200 p-3">
      <summary className="cursor-pointer text-sm font-semibold text-slate-700">日別グラフと明細</summary>
      <div className="mt-3">
        <label className="label">
          グラフの指標
          <select
            className="input mt-1 max-w-52"
            value={metric}
            onChange={(event) => setMetric(event.target.value as Metric)}
          >
            {choices.map((choice) => (
              <option key={choice} value={choice}>
                {metricNames[choice]}
              </option>
            ))}
          </select>
        </label>
        <div className="mt-4 overflow-x-auto rounded-lg bg-slate-50 px-3 py-3">
          <div className="flex h-28 min-w-max items-end gap-1 border-b border-slate-300" aria-hidden="true">
            {series.days.map((row) => {
              const value = row.counts[metric];
              return (
                <div key={row.day} className="w-5 grow bg-slate-50" title={`${row.day} ${value ?? "未取得"}`}>
                  <div
                    className={value === undefined ? "bg-slate-300" : "rounded-t-sm bg-teal-600"}
                    style={{ height: value === undefined ? 3 : Math.max(1, (value / max) * 110) }}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex justify-between gap-3 text-xs text-slate-500">
            <span>{series.days[0]?.day}</span>
            <span>{series.days.at(-1)?.day}</span>
          </div>
        </div>
        <div className="mt-3 max-h-56 overflow-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-slate-600">
                <th className="p-2">日付</th>
                <th className="p-2">{metricNames[metric]}</th>
              </tr>
            </thead>
            <tbody>
              {series.days.map((row) => (
                <tr key={row.day} className="border-b border-slate-100">
                  <th scope="row" className="p-2 text-left font-normal">
                    {row.day}
                  </th>
                  <td className="p-2">{row.counts[metric]?.toLocaleString("ja-JP") ?? "未取得"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </details>
  );
}

function SeriesCard({ series, length, onMetric }: { series: ReportSeries & { medium: Medium }; length: number; onMetric?: ReportEditing["onMetric"] }) {
  const hasManual = series.summaries.some((row) => row.manual);
  const metrics = onMetric ? reportMediaMetrics(series.medium, series.summaries) : series.summaries.map(({ metric }) => metric);
  const totals = new Map(series.summaries.map((summary) => [summary.metric, summary]));
  const automatic = new Map((series.automaticSummaries ?? series.summaries).filter((row) => !row.manual).map((row) => [row.metric, row]));
  return (
    <section className="brokerage-report-section rounded-xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-bold text-slate-950">{media[series.medium].name}</h3>
        {series.channelStatus && (
          <p className="text-xs text-slate-600">
            {listingStatuses[series.channelStatus]} · 確認 {series.checkedOn}
            {series.refresh && <span className="brokerage-print-hide"> · 自動取得 {series.refresh}</span>}
          </p>
        )}
      </div>
      {metrics.length > 0 && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-700">
                <th className="p-2">指標</th>
                <th className="p-2 text-right">期間合計</th>
                <th className="p-2 text-right">直前同日数</th>
              </tr>
            </thead>
            <tbody>
              {metrics.map((metric) => {
                const row = totals.get(metric);
                const metricLabel = onMetric ? reportMediaMetricLabel(series.medium, metric) : metricNames[metric];
                return (
                  <tr key={metric} className="border-b border-slate-100">
                    <th scope="row" className="p-2 font-medium">{metricLabel}</th>
                    <td className="p-2 text-right font-semibold tabular-nums">
                      {onMetric ? (
                        <div className="ml-auto max-w-32">
                          <ReportNumberInput compact label={`${media[series.medium].name} ${metricLabel}`}
                            value={row?.manual ? row.total : null} automatic={automatic.get(metric)?.total} max={1_000_000_000}
                            onChange={(value) => onMetric(series.medium, metric, value)} />
                          {row?.manual ? <p className="text-xs font-normal text-teal-800">手入力</p>
                            : row && row.measured < length && <p className="text-xs font-normal text-slate-600">一部取得</p>}
                        </div>
                      ) : row ? reportMetricTotal(row, length) : null}
                    </td>
                    <td className="p-2 text-right tabular-nums">{row?.previous?.toLocaleString("ja-JP") ?? "比較なし"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {!hasManual && series.analysis.length > 0 && (
        <ul className="mt-3 list-inside list-disc space-y-1 text-sm text-slate-700">
          {series.analysis.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {series.sources.length > 0 && (
        <p className="mt-3 break-words text-xs text-slate-500">
          出典　{series.sources.join("、")}
          {series.observedAt &&
            ` · 最終取得 ${new Date(series.observedAt).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "medium", timeStyle: "short" })}`}
        </p>
      )}
      {series.screenshot && <figure className="mt-3"><img className="max-h-96 object-contain" src={series.screenshot} alt="媒体の反響グラフ" />{series.screenshotFrom && series.screenshotTo && <figcaption className="text-xs text-slate-600">グラフの対象期間 {series.screenshotFrom} ～ {series.screenshotTo}</figcaption>}</figure>}
      <MetricGraph series={series} />
    </section>
  );
}

export function BrokerageReportView({ report, onClose, editing }: { report: BrokerageReport; onClose: () => void; editing?: ReportEditing }) {
  const { snapshot } = report;
  const a = editing?.activity ?? snapshot.activity;
  const f = editing?.form ?? snapshot.form;
  const length = daysInMetricReport({ from: report.period_start, to: report.period_end });

  function openPrintPdf() {
    if (report.id === "preview") {
      window.print();
      return;
    }
    const tab = window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    void import("@/lib/brokeragePdf").then(async ({ reportPdf, downloadReport }) => {
      if (!tab) {
        await downloadReport(report);
        return;
      }
      const url = URL.createObjectURL(await reportPdf(report));
      tab.location.replace(url);
      setTimeout(() => URL.revokeObjectURL(url), 120_000);
    }).catch(() => {
      tab?.close();
      alert("PDFを作成できませんでした");
    });
  }
  return (
    <article className="brokerage-report rounded-2xl border border-slate-200 bg-white p-4 sm:p-7" aria-label="媒介報告書">
      <div className={`brokerage-print-hide mb-5 flex flex-wrap items-start justify-between gap-2 ${editing ? "border-b border-teal-100 bg-white pb-3 sm:sticky sm:top-0 sm:z-10 sm:pt-2" : ""}`}>
        <button className="btn-secondary" onClick={onClose}>
          報告書を閉じる
        </button>
        {editing?.actions}
        {!editing && report.id !== "preview" && (
          <button
            className="btn-secondary"
            onClick={() =>
              void import("@/lib/brokeragePdf")
                .then((m) => m.downloadReport(report))
                .catch(() => alert("PDFを作成できませんでした"))
            }
          >
            保存内容のPDF
          </button>
        )}
        {!editing && report.id !== "preview" && (
          <button className="btn-secondary" onClick={() => void import("@/lib/brokerageWorkbook")
            .then(({ downloadReportWorkbook }) => downloadReportWorkbook(report))
            .catch(() => alert("スプレッドシートを作成できませんでした"))}>
            スプレッドシートを保存（Excel）
          </button>
        )}
        {!editing && <button className="btn-secondary" onClick={openPrintPdf}>
          <Printer className="h-4 w-4" />
          印刷・PDF保存
        </button>}
      </div>
      <header className="mb-5 border-b-2 border-teal-700 pb-4">
        <p className="text-sm font-semibold text-teal-800">{snapshot.company}</p>
        <h2 className="mt-1 text-2xl font-bold text-slate-950">
          {report.id === "preview" ? "反響指標の集計" : "業務処理状況報告書"}
        </h2>
        {f?.recipient && <p className="mt-2 text-sm">{f.recipient}</p>}
        {f?.number != null && <p className="text-sm">No. {f.number}</p>}
        <p className="mt-3 text-base font-semibold">{snapshot.property}</p>
        <p className="text-sm text-slate-600">{snapshot.address}</p>
        <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <div className={report.delivered_on ? undefined : "brokerage-print-hide"}>
            <dt className="text-slate-500">報告実施日</dt>
            <dd>{report.delivered_on ?? "未報告・下書き"}</dd>
          </div>
          <div>
            <dt className="text-slate-500">次回報告日</dt>
            <dd>{snapshot.nextReportOn ?? "未定"}</dd>
          </div>
        </dl>
      </header>
      <p className="mb-4 text-sm leading-relaxed text-slate-600">
        作成日は {japanDay(new Date(snapshot.createdAt))}{" "}
        です。集計最終日の数値は作成後に増える場合があります。媒体ごとに集計方法が異なるため、反響は合算していません。
      </p>
      {editing?.settings}
      {report.id !== "preview" && <ReportSalesActivity form={f ?? blankReportForm} activity={a}
        prMedia={reportPrMedia(snapshot.series)} onForm={editing?.onForm} onActivity={editing?.onActivity} />}
      {report.id !== "preview" && a && (
        <section className="mb-4 space-y-2 whitespace-pre-wrap break-words text-sm leading-relaxed">
          <h3 className="font-bold">問い合わせ状況</h3>
          {editing ? (
            <>
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 p-3 lg:grid-cols-3">
                {inquiryCounts.map(([key, label]) => (
                  <label key={key} className="label min-w-0">
                    {label}
                    <ReportNumberInput label={label} value={a[key]} automatic={key === "calls" ? a.sheetPhone?.count : undefined}
                      onChange={(value) => editing.onActivity({ ...a, [key]: value })} />
                    {key === "calls" && a.sheetPhone && <span className="mt-1 block text-xs font-normal text-slate-600">
                      集計シート {a.sheetPhone.count}件{a.calls != null && "・手入力を使用"}
                    </span>}
                  </label>
                ))}
                {inquiryBreakdown.map(([key, label]) => (
                  <label key={key} className="label min-w-0">
                    {label}
                    <ReportNumberInput label={label} value={editing.form[key]}
                      onChange={(value) => editing.onForm({ ...editing.form, [key]: value })} />
                  </label>
                ))}
              </div>
              {([["inquiryNotes", "問い合わせの経過"], ["partnerInquiryNotes", "他社掲載経由の問い合わせ状況"]] as const)
                .map(([key, label]) => (
                  <label key={key} className="label">
                    {label}
                    <textarea className="input mt-1" value={a[key] ?? ""} maxLength={1000} rows={2}
                      onChange={(event) => editing.onActivity({ ...a, [key]: event.target.value })} />
                  </label>
                ))}
            </>
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 p-3 lg:grid-cols-3">
                {[...inquiryCounts.map(([key, label]) => [label, a[key] ?? (key === "calls" ? a.sheetPhone?.count : undefined)] as const),
                  ...inquiryBreakdown.map(([key, label]) => [label, f?.[key]] as const)].map(([label, count]) => (
                  <div key={label}>
                    <dt className="font-semibold">{label}</dt>
                    <dd>{count == null ? "―" : `${count}件`}</dd>
                  </div>
                ))}
              </dl>
              {a.inquiryNotes && <p>{a.inquiryNotes}</p>}
              {a.partnerInquiryNotes && <p>他社掲載経由　{a.partnerInquiryNotes}</p>}
            </>
          )}
          <h3 className="pt-2 font-bold">当社所見及び交渉経過連絡欄</h3>
          {editing ? (
            <>
              <button type="button" className="btn-secondary brokerage-print-hide" onClick={editing.writeSellerComment}>売主様向けの文案を入れる</button>
              {([["comment", "報告コメント", 5000, 7], ["ongoing", "前回からの継続案件", 2000, 2]] as const)
                .map(([key, label, maxLength, rows]) => (
                  <label key={key} className="label">
                    {label}
                    <textarea className="input mt-1" value={a[key]} maxLength={maxLength} rows={rows}
                      onChange={(event) => editing.onActivity({ ...a, [key]: event.target.value })} />
                  </label>
                ))}
            </>
          ) : (
            <>
              <p>{a.comment}</p>
              {a.ongoing && <p>継続案件　{a.ongoing}</p>}
            </>
          )}
          {snapshot.competition?.checked && (
            <>
              <h3 className="font-bold">競合物件　{snapshot.competition.checked} 確認</h3>
              {competitionLines(snapshot.competition).map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </>
          )}
        </section>
      )}
      <div className="space-y-3">
        <p className="text-sm font-semibold text-slate-700">集計期間　{report.period_start} ～ {report.period_end}</p>
        {editing && <p className="brokerage-print-hide text-xs text-slate-600">表の数値を直接変更できます。入力を消すと取得済みの値に戻ります。</p>}
        {reportMediaSeries(report).map((series) => (
          <SeriesCard key={series.medium} series={series} length={length} onMetric={editing?.onMetric} />
        ))}
        {editing?.extraMedia}
      </div>
    </article>
  );
}
