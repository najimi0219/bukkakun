"use client";

import type { Activity } from "@/lib/brokerage";
import { reportFormActivityFields, reportPrMediaLimit, reportPrintAdvertisingLimit, type ReportForm } from "@/lib/brokerageReportForm";

export function ReportSalesActivity({ form, activity, prMedia, onForm, onActivity }: {
  form: ReportForm;
  activity?: Activity;
  prMedia: string;
  onForm?: (value: ReportForm) => void;
  onActivity?: (value: Activity) => void;
}) {
  const printed = form.printAdvertisingDates;
  const posted = form.prMedia ?? prMedia;
  const other = [reportFormActivityFields.filter(([key]) => form[key]).map(([, label]) => label).join("、"), activity?.other]
    .filter(Boolean).join("\n");
  return (
    <section className="mb-4 space-y-3 rounded-lg border border-slate-200 p-3" aria-label="販売活動状況">
      <h3 className="font-bold">販売活動状況</h3>
      {onForm && activity && onActivity ? (
        <>
          <label className="label">
            情報誌（紙）等
            <input className="input mt-1" maxLength={reportPrintAdvertisingLimit} value={printed}
              onChange={(event) => onForm({ ...form, printAdvertisingDates: event.target.value })} />
          </label>
          <div>
            <label className="label">
              PR媒体への掲示
              <input className="input mt-1" maxLength={reportPrMediaLimit} value={posted}
                onChange={(event) => onForm({ ...form, prMedia: event.target.value })} />
            </label>
            {form.prMedia != null && <button className="btn-ghost mt-1 text-xs" type="button"
              onClick={() => onForm({ ...form, prMedia: null })}>掲載情報から入れ直す</button>}
          </div>
          <fieldset className="flex flex-wrap items-center gap-3">
            <legend className="mb-1 text-sm font-semibold">その他</legend>
            {reportFormActivityFields.map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={form[key]} onChange={(event) => onForm({ ...form, [key]: event.target.checked })} />
                {label}
              </label>
            ))}
            <textarea aria-label="その他の販売活動" className="input w-full" maxLength={2000} rows={2} value={activity.other}
              onChange={(event) => onActivity({ ...activity, other: event.target.value })} />
          </fieldset>
        </>
      ) : (
        <dl className="space-y-2 text-sm">
          {[["情報誌（紙）等", printed], ["PR媒体への掲示", posted], ["その他", other]].map(([label, value]) => (
            <div key={label}>
              <dt className="font-semibold text-slate-700">{label}</dt>
              <dd className="whitespace-pre-wrap break-words">{value || "―"}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
