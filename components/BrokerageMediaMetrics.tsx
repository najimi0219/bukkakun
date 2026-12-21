import {
  daysInMetricReport,
  metricChange,
  metricNames,
  type MediaMetricReport,
  type Medium,
  type Metric,
  type ReportSeries,
} from "@/lib/brokerage";

const metrics = Object.keys(metricNames) as Metric[];

function total(summary: ReportSeries["summaries"][number] | undefined, days: number) {
  if (!summary) return "未取得";
  const count = summary.total.toLocaleString("ja-JP");
  if (summary.manual) return count + "（手入力）";
  return summary.measured === days ? count : `${count}（${summary.measured}/${days}日）`;
}

export function BrokerageMediaMetrics({ medium, reports }: { medium: Medium; reports: MediaMetricReport[] }) {
  const [latest, prior] = reports;
  if (!latest) return null;
  const currentSeries = latest.series.find((row) => row.medium === medium);
  const priorSeries = prior?.series.find((row) => row.medium === medium);
  const currentMetrics = new Map(currentSeries?.summaries.map((row) => [row.metric, row]));
  const priorMetrics = new Map(priorSeries?.summaries.map((row) => [row.metric, row]));
  const rows = metrics.filter((metric) => currentMetrics.has(metric) || priorMetrics.has(metric));
  const latestDays = daysInMetricReport(latest);
  const priorDays = prior ? daysInMetricReport(prior) : 0;
  const differentReference = !!(
    currentSeries?.reference &&
    priorSeries?.reference &&
    currentSeries.reference !== priorSeries.reference
  );

  return (
    <div className="mt-3 space-y-1.5 border-t border-slate-200 pt-2 text-xs text-slate-700">
      <h4 className="font-semibold">前回報告までの係数</h4>
      {rows.length === 0 ? (
        <p>報告済みの係数はありません。</p>
      ) : (
        <>
          <p>
            前回 {latest.deliveredOn} 報告　集計 {latest.from} ～ {latest.to}
          </p>
          {prior && (
            <p>
              前々回 {prior.deliveredOn} 報告　集計 {prior.from} ～ {prior.to}
            </p>
          )}
          <table className="w-full text-left tabular-nums">
            <thead>
              <tr className="border-b border-slate-200">
                <th scope="col" className="py-1 pr-1">
                  指標
                </th>
                <th scope="col" className="p-1 text-right">
                  前回
                </th>
                {prior && (
                  <th scope="col" className="p-1 text-right">
                    前々回
                  </th>
                )}
                {prior && (
                  <th scope="col" className="py-1 pl-1 text-right">
                    増減率
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((metric) => {
                const current = currentMetrics.get(metric);
                const previous = priorMetrics.get(metric);
                const delta =
                  current && previous && !differentReference ? metricChange(current, previous, latestDays, priorDays) : null;
                return (
                  <tr className="border-b border-slate-200/70" key={metric}>
                    <th scope="row" className="py-1 pr-1 font-medium">
                      {metricNames[metric]}
                    </th>
                    <td className="p-1 text-right">{total(current, latestDays)}</td>
                    {prior && <td className="p-1 text-right">{total(previous, priorDays)}</td>}
                    {prior && <td className="py-1 pl-1 text-right font-semibold">{delta ?? "―"}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {differentReference ? (
            <p>媒体の物件IDが変わったため、増減率は算出できません。</p>
          ) : (
            prior && latestDays !== priorDays && <p>集計日数が異なるため、増減率は1日あたりの値で比較しています。</p>
          )}
          {prior && <p>取得日がそろっている指標を比較します。</p>}
        </>
      )}
    </div>
  );
}
