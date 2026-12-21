"use client";
import { useState, useEffect } from "react";
import { applyManualReportCounts, blankActivity, draftComment, manualReportCounts, media, reportGraphMetrics, reportMediaSeries, type BrokerageReport } from "@/lib/brokerage";
import { blankReportForm, reportFormTextFields } from "@/lib/brokerageReportForm";
import { brokerageReportPath, brokerageRequest } from "./brokerageClient";
import { graphImage } from "./BrokerageFiles";
import { replaceReportMetric, ReportMediaInputs } from "./ReportMediaInputs";
import { BrokerageReportView } from "./BrokerageReportView";
export function ReportEditor({
  report,
  scope,
  onSaved,
  onDirty,
  onClose,
  canCopyLink,
  refreshMetrics,
}: {
  report: BrokerageReport;
  scope: { tenantId: string; propertyId: string };
  onSaved: (r: BrokerageReport) => void;
  onDirty: (v: boolean) => void;
  onClose: () => void;
  canCopyLink?: boolean;
  refreshMetrics: (draft: BrokerageReport) => Promise<BrokerageReport>;
}) {
  const [a, set] = useState(() => ({ ...blankActivity, ...report.snapshot.activity }));
  const [form, setForm] = useState(() => ({ ...blankReportForm, ...report.snapshot.form }));
  const [mediaCounts, setMediaCounts] = useState(() => manualReportCounts(report.snapshot.series));
  const [graphs, setGraphs] = useState<Record<string, string | null>>({});
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState("");
  const dirty =
    Object.keys(graphs).length > 0 || JSON.stringify(a) !== JSON.stringify({ ...blankActivity, ...report.snapshot.activity }) ||
    JSON.stringify(form) !== JSON.stringify({ ...blankReportForm, ...report.snapshot.form }) ||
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
      set({ ...blankActivity, ...result.report.snapshot.activity });
      setForm({ ...blankReportForm, ...result.report.snapshot.form });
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

  async function copyLink() {
    const url = new URL(brokerageReportPath(scope, report.id), window.location.origin);
    setError("");
    try {
      await navigator.clipboard.writeText(url.href);
      setMessage("報告書リンクをコピーしました");
    } catch {
      setError("報告書リンクをコピーできませんでした");
    }
  }

  async function refresh() {
    if (dirty || busy) return;
    setBusy(true);
    setError("");
    setMessage("媒体の反響を取得しています…");
    try {
      const updated = await refreshMetrics(report);
      onSaved(updated);
      set({ ...blankActivity, ...updated.snapshot.activity });
      setMediaCounts(manualReportCounts(updated.snapshot.series));
      const missing = reportMediaSeries(updated).filter((row) => row.channelStatus === "listed" && !row.screenshot && !reportGraphMetrics(row).length)
        .map(({ medium }) => media[medium].name);
      setMessage(missing.length ? `取得結果を反映しました。日別データ未取得　${missing.join("、")}` : "媒体の反響を更新しました");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "媒体の反響を更新できませんでした");
      setMessage("");
    } finally {
      setBusy(false);
    }
  }

  const settings = (
      <details className="brokerage-print-hide mb-4 rounded-lg border border-slate-200 p-3">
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
      </details>
  );
  const attachments = (
    <details className="brokerage-print-hide space-y-2 rounded-lg border border-slate-200 p-3">
      <summary className="cursor-pointer text-sm font-semibold">グラフの添付</summary>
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
    </details>
  );
  const actions = (
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <button className="btn-primary" disabled={!dirty} onClick={() => void save("draft")}>
          変更を保存
        </button>
        <button className="btn-secondary" onClick={() => void save("pdf")}>
          この内容で作成（PDF）
        </button>
        <button className="btn-secondary" onClick={() => void save("xlsx")}>
          この内容で作成（スプレッドシート）
        </button>
        <button className="btn-secondary" disabled={dirty} onClick={() => void refresh()}>媒体反響を再取得</button>
        {canCopyLink && <button className="btn-ghost" onClick={() => void copyLink()}>報告書リンクをコピー</button>}
        <p className="text-sm" role="status">
          {busy ? (message || "処理中…") : [dirty && "未保存の変更があります", message].filter(Boolean).join("　")}
        </p>
        {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      </div>
  );
  const series = applyManualReportCounts(report.snapshot.series, mediaCounts).map((row) =>
    row.medium !== "bukkenlink" && row.medium in graphs
      ? { ...row, screenshot: graphs[row.medium] ?? undefined, screenshotFrom: undefined, screenshotTo: undefined }
      : row);
  function writeSellerComment() {
    const comment = draftComment(series, report.snapshot.competition, undefined, report.snapshot.price ?? 0, report.period_start, {
      end: report.period_end, calls: a.calls ?? a.sheetPhone?.count, tours: a.tours, prMedia: form.prMedia,
    });
    if (comment === a.comment) return;
    if (a.comment.trim() && !window.confirm("現在の報告コメントを売主様向けの文案に差し替えますか？")) return;
    set({ ...a, comment });
  }
  return (
    <fieldset data-report-dirty={dirty || busy} disabled={busy} className="min-w-0">
      <BrokerageReportView report={{ ...report, snapshot: { ...report.snapshot, series } }} onClose={onClose}
        editing={{ activity: a, form, onActivity: set, onForm: setForm,
          onMetric: (medium, metric, value) => setMediaCounts((current) => replaceReportMetric(current, medium, metric, value)),
          actions, settings, writeSellerComment, extraMedia: <>
            <ReportMediaInputs series={report.snapshot.series} entered={mediaCounts} onChange={setMediaCounts} />
            {attachments}
          </>,
        }} />
    </fieldset>
  );
}
