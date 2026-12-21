"use client";

import { useState } from "react";
import { isMedium, media, metricNames, type ManualReportCounts, type Medium, type Metric, type ReportSeries } from "@/lib/brokerage";
import { ReportNumberInput } from "./ReportNumberInput";

const preferred: Medium[] = ["suumo", "homes", "athome"];
const fields: Partial<Record<Medium, Metric[]>> = {
  suumo: ["impressions", "views", "inquiries", "favorites", "viewings"],
  homes: ["views", "inquiries", "adClicks"],
  athome: ["views", "inquiries", "favorites"],
  reins: ["views", "documentViews"],
};

export function reportMediaMetricLabel(medium: Medium, metric: Metric) {
  if (medium === "reins" && metric === "views") return "物件引合";
  if (medium === "suumo" && metric === "impressions") return "一覧PV";
  if (medium === "suumo" && metric === "views") return "詳細PV";
  if (medium === "suumo" && metric === "inquiries") return "資料請求";
  if (medium === "athome" && metric === "views") return "詳細アクセス";
  if (medium === "athome" && metric === "inquiries") return "メール反響";
  return metricNames[metric];
}

export function reportMediaMetrics(medium: Medium, summaries: ReportSeries["summaries"]) {
  return [...new Set([...(fields[medium] ?? ["views", "inquiries"]), ...summaries.map(({ metric }) => metric)])] as Metric[];
}

export function replaceReportMetric(entered: ManualReportCounts, medium: Medium, metric: Metric, value: number | null): ManualReportCounts {
  const counts = { ...entered[medium] };
  if (value === null) delete counts[metric];
  else counts[metric] = value;
  const result = { ...entered };
  if (Object.keys(counts).length) result[medium] = counts;
  else delete result[medium];
  return result;
}

export function ReportMediaInputs({ series, entered, onChange }: {
  series: ReportSeries[];
  entered: ManualReportCounts;
  onChange: (value: ManualReportCounts) => void;
}) {
  const registered = series.flatMap(({ medium }) => medium === "bukkenlink" ? [] : [medium]);
  const options = [...new Set([...preferred, ...(Object.keys(media) as Medium[])])].filter((m) => !registered.includes(m));
  const [selection, setSelected] = useState<Medium>();
  const selected = selection && options.includes(selection) ? selection : options[0];
  if (!selected) return null;
  const counts = entered[selected] ?? {};

  return (
    <details className="brokerage-print-hide space-y-3 rounded-lg border border-slate-200 p-3">
      <summary className="cursor-pointer text-sm font-semibold">その他の媒体の反響を追加</summary>
      <label className="label sm:max-w-60">
        反響を入力する媒体
        <select className="input mt-1" value={selected} onChange={(event) => {
          if (isMedium(event.target.value)) setSelected(event.target.value);
        }}>
          {options.map((medium) => <option key={medium} value={medium}>{media[medium].name}
            {Object.keys(entered[medium] ?? {}).length > 0 ? "（手入力あり）" : ""}</option>)}
        </select>
      </label>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {reportMediaMetrics(selected, []).map((metric) => (
          <label key={`${selected}:${metric}`} className="label">
            {reportMediaMetricLabel(selected, metric)}
            <ReportNumberInput label={`${media[selected].name} ${reportMediaMetricLabel(selected, metric)}を追加`}
              value={counts[metric]} max={1_000_000_000}
              onChange={(value) => onChange(replaceReportMetric(entered, selected, metric, value))} />
          </label>
        ))}
      </div>
    </details>
  );
}
