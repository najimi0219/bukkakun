"use client";

import { useEffect, useState } from "react";
import {
  inquirySheetColumn, inquirySheetCsvUrl, inquirySheetLink, inquirySheetMaxSize, type InquirySheetStatus,
} from "@/lib/brokerageInquirySheet";
import { brokerageRequest } from "./brokerageClient";

export function BrokerageInquirySheet({ tenantId, propertyId }: { tenantId: string; propertyId: string }) {
  const [status, setStatus] = useState<InquirySheetStatus>({ importedAt: null, column: inquirySheetColumn(propertyId) });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void brokerageRequest<InquirySheetStatus>("inquiry-sheet-status", { tenantId, propertyId }, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setStatus(result); })
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [tenantId, propertyId]);

  async function importSheet(file: File) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (file.size > inquirySheetMaxSize) throw new Error("CSVを1 MB以内で指定してください");
      const csv = await file.text();
      const result = await brokerageRequest<InquirySheetStatus>("import-inquiry-sheet", { tenantId, propertyId, csv });
      setStatus(result);
      setMessage("確認済みの物件の件数を更新しました。報告書を開き直すか保存すると集計が反映されます。");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "問い合わせ数を取り込めませんでした");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm">
      <h4 className="font-semibold">電話等の問い合わせ集計</h4>
      <div className="flex flex-wrap items-center gap-2">
        <a className="btn-secondary" href={inquirySheetLink(status.column)} target="_blank" rel="noreferrer">問い合わせ集計シートを開く</a>
        <a className="btn-secondary" href={inquirySheetCsvUrl} target="_blank" rel="noreferrer">CSVをダウンロード</a>
        <label className="btn-secondary cursor-pointer focus-within:ring-2 focus-within:ring-teal-600" aria-disabled={busy}>
          {busy ? "取り込み中…" : "CSVを取り込む"}
          <input className="sr-only" type="file" accept=".csv,text/csv" disabled={busy}
            aria-label="問い合わせ集計シートのCSVを取り込む"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void importSheet(file);
            }} />
        </label>
      </div>
      <p className="text-xs text-slate-600">
        {status.importedAt && `最終取り込み ${new Date(status.importedAt).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })}　`}
        {status.column ? "集計シートの記録を媒介報告の電話反響に反映します。" : "この物件の集計列は未確認です。"}
      </p>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert" className="text-red-800">{error}</p>}
    </div>
  );
}
