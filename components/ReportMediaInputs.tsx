"use client";

import { useState } from "react";
import { isMedium, media, metricNames, type ManualReportCounts, type Medium, type Metric, type ReportSeries } from "@/lib/brokerage";

const preferred: Medium[] = ["suumo", "homes", "athome"];
const fields: Partial<Record<Medium, Metric[]>> = {
  suumo: ["impressions", "views", "inquiries", "favorites", "viewings"],
  homes: ["views", "inquiries", "adClicks"],
  athome: ["views", "inquiries", "favorites"],
  reins: ["views", "documentViews"],
};

function label(medium: Medium, metric: Metric) {
  if (medium === "reins" && metric === "views") return "物件引合";
  if (medium === "suumo" && metric === "impressions") return "一覧PV";
  if (medium === "suumo" && metric === "views") return "詳細PV";
  if (medium === "suumo" && metric === "inquiries") return "資料請求";
  if (medium === "athome" && metric === "views") return "詳細アクセス";
  if (medium === "athome" && metric === "inquiries") return "メール反響";
  return metricNames[metric];
}

export function ReportMediaInputs({ series, entered, onChange }: {
  series: ReportSeries[];
  entered: ManualReportCounts;
  onChange: (value: ManualReportCounts) => void;
}) {
  const registered = series.flatMap(({ medium }) => medium === "bukkenlink" ? [] : [medium]);
  const options = [...new Set([...preferred, ...registered, ...(Object.keys(media) as Medium[])])];
  const [selected, setSelected] = useState<Medium>(registered.find((medium) => preferred.includes(medium)) ?? registered[0] ?? "suumo");
  const channel = series.find((row) => row.medium === selected);
  const automatic = channel?.automaticSummaries ?? channel?.summaries ?? [];
  const counts = entered[selected] ?? {};
  const metrics = [...new Set([
    ...(fields[selected] ?? ["views", "inquiries"]),
    ...automatic.map(({ metric }) => metric),
    ...(Object.keys(counts) as Metric[]),
  ])];

  function change(metric: Metric, value: string) {
    const next = { ...counts };
    if (value === "") delete next[metric];
    else next[metric] = Number(value);
    const result = { ...entered, [selected]: next };
    if (!Object.keys(next).length) delete result[selected];
    onChange(result);
  }

  return (
    <section className="space-y-3 rounded-lg border border-teal-200 bg-white p-3" aria-labelledby="report-media-inputs">
      <h4 id="report-media-inputs" className="font-semibold">媒体別の反響を手入力</h4>
      <p className="text-xs leading-relaxed text-slate-600">
        この報告期間の合計を入力してください。空欄には取得済みの値を使います。確認した結果がゼロの場合は「0」を入力してください。
      </p>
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
        {metrics.map((metric) => {
          const recorded = automatic.find((entry) => entry.metric === metric)?.total;
          return (
            <label key={metric} className="label">
              {label(selected, metric)}
              <input type="number" inputMode="numeric" min="0" max="1000000000" step="1"
                className="input mt-1" placeholder={recorded === undefined ? "未取得" : "取得済み " + recorded.toLocaleString("ja-JP")}
                value={counts[metric] ?? ""} onChange={(event) => change(metric, event.target.value)} />
            </label>
          );
        })}
      </div>
    </section>
  );
}
