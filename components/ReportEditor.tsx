"use client";
import { useState, useEffect } from "react";
import { blankActivity, media, type BrokerageReport } from "@/lib/brokerage";
import { brokerageRequest } from "./brokerageClient";
import { graphImage } from "./BrokerageFiles";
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
  const [graphs, setGraphs] = useState<Record<string, string | null>>({});
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState("");
  const dirty =
    Object.keys(graphs).length > 0 || JSON.stringify(a) !== JSON.stringify(report.snapshot.activity ?? blankActivity);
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
  async function save(pdf: boolean) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await brokerageRequest<{ report: BrokerageReport }>("save-report", {
        ...scope,
        reportId: report.id,
        revision: report.revision,
        activity: a,
        graphs,
        pdf,
      });
      onSaved(result.report);
      set(result.report.snapshot.activity!);
      setGraphs({});
      if (pdf) await (await import("@/lib/brokeragePdf")).downloadReport(result.report);
      setMessage(pdf ? "PDFを作成しました。売主への報告後に報告済みとして記録してください。" : "下書きを保存しました");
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
              placeholder="未記録"
              value={a[k] ?? ""}
              onChange={(e) => set({ ...a, [k]: e.target.value === "" ? null : Number(e.target.value) })}
            />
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
        <button className="btn-primary" onClick={() => void save(true)}>
          この内容で作成（PDF）
        </button>
        <button className="btn-secondary" onClick={() => void save(false)}>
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
