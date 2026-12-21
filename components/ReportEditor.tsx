"use client";
import { useState, useEffect } from "react";
import { blankActivity, manualReportCounts, media, type BrokerageReport } from "@/lib/brokerage";
import { blankReportForm, reportFormActivityFields, reportFormTextFields } from "@/lib/brokerageReportForm";
import { brokerageRequest } from "./brokerageClient";
import { graphImage } from "./BrokerageFiles";
import { ReportMediaInputs } from "./ReportMediaInputs";
export function ReportEditor({
  report,
  scope,
  onSaved,
  onDirty,
}: {
  report: BrokerageReport;
  scope: { tenantId: string; propertyId: string };
  onSaved: (r: BrokerageReport) => void;
  onDirty: (v: boolean) => void;
}) {
  const [a, set] = useState(report.snapshot.activity ?? blankActivity);
  const [form, setForm] = useState(report.snapshot.form ?? blankReportForm);
  const [mediaCounts, setMediaCounts] = useState(() => manualReportCounts(report.snapshot.series));
  const [graphs, setGraphs] = useState<Record<string, string | null>>({});
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState("");
  const dirty =
    Object.keys(graphs).length > 0 || JSON.stringify(a) !== JSON.stringify(report.snapshot.activity ?? blankActivity) ||
    JSON.stringify(form) !== JSON.stringify(report.snapshot.form ?? blankReportForm) ||
    JSON.stringify(mediaCounts) !== JSON.stringify(manualReportCounts(report.snapshot.series));
  useEffect(() => {
    onDirty(dirty || busy);
    return () => onDirty(false);
  }, [dirty, busy, onDirty]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  async function save(format: "draft" | "pdf" | "xlsx") {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await brokerageRequest<{ report: BrokerageReport }>("save-report", {
        ...scope,
        reportId: report.id,
        revision: report.revision,
        activity: a,
        form,
        manualCounts: mediaCounts,
        graphs,
        pdf: format === "pdf",
      });
      onSaved(result.report);
      set(result.report.snapshot.activity!);
      setForm(result.report.snapshot.form ?? blankReportForm);
      setMediaCounts(manualReportCounts(result.report.snapshot.series));
      setGraphs({});
      if (format === "pdf") {
        await (await import("@/lib/brokeragePdf")).downloadReport(result.report);
        setMessage("PDFを作成しました。売主への報告後に報告済みとして記録してください。");
      } else if (format === "xlsx") {
        await (await import("@/lib/brokerageWorkbook")).downloadReportWorkbook(result.report);
        setMessage("編集用のスプレッドシートを作成しました");
      } else {
        setMessage("下書きを保存しました");
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function attach(file: File, m: string) {
    setBusy(true);
    setError("");
    try {
      const image = await graphImage(file);
      setGraphs((g) => ({ ...g, [m]: image }));
    } catch {
      setError("グラフを画像ファイルで指定してください");
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset
      data-report-dirty={dirty || busy}
      disabled={busy}
      className="brokerage-print-hide min-w-0 space-y-4 rounded-xl bg-teal-50 p-4"
    >
      <h3 className="font-bold">報告内容を編集</h3>
      <p className="text-xs text-slate-600">
        報告済みにすると会社の閲覧画面にも表示されます。画像に個人情報や他の物件が含まれていないか確認してください。
      </p>
      <ReportMediaInputs series={report.snapshot.series} entered={mediaCounts} onChange={setMediaCounts} />
      <details className="rounded-lg bg-white p-3">
        <summary className="cursor-pointer text-sm font-semibold">帳票の宛名・会社情報・レインズ登録</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="label">
            報告No.
            <input type="number" className="input mt-1" min="1" max="1000000" value={form.number ?? ""}
              onChange={(e) => setForm({ ...form, number: e.target.value === "" ? null : Number(e.target.value) })} />
          </label>
          {reportFormTextFields.map(({ key, label, max }) => (
            <label key={key} className="label">
              {label}
              <input className="input mt-1" maxLength={max} value={form[key]}
                onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
            </label>
          ))}
          <label className="label">
            登録年月日
            <input type="date" className="input mt-1" value={form.registryDate}
              onChange={(e) => setForm({ ...form, registryDate: e.target.value })} />
          </label>
        </div>
        <fieldset className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
          <legend className="mb-1 font-semibold">販売活動</legend>
          {reportFormActivityFields.map(([key, label]) => (
            <label key={key} className="flex items-center gap-2">
              <input type="checkbox" checked={form[key]}
                onChange={(e) => setForm({ ...form, [key]: e.target.checked })} />
              {label}
            </label>
          ))}
        </fieldset>
      </details>
      {report.snapshot.series.map((row) => {
        const m = row.medium;
        if (m === "bukkenlink") return null;
        const image = m in graphs ? graphs[m] : row.screenshot;
        return (
          <div key={m} className="rounded-lg bg-white p-3 text-sm">
            <label
              className="block focus:ring"
              tabIndex={0}
              onPaste={(e) => {
                const file = e.clipboardData.files[0];
                if (file && !busy) {
                  e.preventDefault();
                  void attach(file, m);
                }
              }}
            >
              {media[m].name}　グラフのスクリーンショット（選択・貼り付け）
              <input
                className="mt-2 block max-w-full"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void attach(file, m);
                  e.target.value = "";
                }}
              />
            </label>
            {image && (
              <>
                <img src={image} className="my-2 max-h-60" alt={media[m].name + "のグラフ"} />
                <button className="btn-secondary" onClick={() => setGraphs({ ...graphs, [m]: null })}>
                  画像を外す
                </button>
              </>
            )}
          </div>
        );
      })}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {(
          [
            ["calls", "電話反響"],
            ["emails", "個別メール数"],
            ["tours", "案内数"],
            ["partnerInquiryCount", "他社掲載経由の問い合わせ件数"],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className="label">
            {label}
            <input
              type="number"
              min="0"
              className="input mt-1"
              placeholder={k === "calls" && a.sheetPhone ? String(a.sheetPhone.count) : "未記録"}
              value={a[k] ?? ""}
              onChange={(e) => set({ ...a, [k]: e.target.value === "" ? null : Number(e.target.value) })}
            />
            {k === "calls" && a.sheetPhone && (
              <span className="mt-1 block text-xs font-normal text-slate-600">
                集計シート {a.sheetPhone.count}件（記録 {a.sheetPhone.days}日分）{a.calls == null ? "" : "。手入力を使用します。"}
              </span>
            )}
          </label>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {([["customerCalls", "顧客電話"], ["agentCalls", "業者電話"]] as const).map(([key, label]) => (
          <label key={key} className="label">
            {label}
            <input type="number" min="0" max="1000000" className="input mt-1" placeholder="未記録"
              value={form[key] ?? ""} onChange={(e) => setForm({
                ...form, [key]: e.target.value === "" ? null : Number(e.target.value),
              })} />
          </label>
        ))}
      </div>
      {(
        [
          ["other", "その他活動"],
          ["partnerInquiryNotes", "他社掲載経由の問い合わせ状況"],
          ["ongoing", "前回からの継続案件"],
          ["comment", "報告コメント"],
        ] as const
      ).map(([k, label]) => (
        <label key={k} className="label">
          {label}
          <textarea
            rows={k === "comment" ? 7 : 2}
            className="input mt-1"
            maxLength={k === "comment" ? 5000 : k === "partnerInquiryNotes" ? 1000 : 2000}
            value={a[k] ?? ""}
            onChange={(e) => set({ ...a, [k]: e.target.value })}
          />
        </label>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" onClick={() => void save("pdf")}>
          この内容で作成（PDF）
        </button>
        <button className="btn-secondary" onClick={() => void save("xlsx")}>
          この内容で作成（スプレッドシート）
        </button>
        <button className="btn-secondary" onClick={() => void save("draft")}>
          下書きを保存
        </button>
        <p className="text-sm" role="status">
          {busy ? "処理中…" : dirty ? "未保存の変更があります" : message}
        </p>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-800">
          {error}
        </p>
      )}
    </fieldset>
  );
}
