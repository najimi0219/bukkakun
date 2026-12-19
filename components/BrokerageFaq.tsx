"use client";

import { useEffect, useState } from "react";
import { defaultQuestions, type FaqItem, type PropertyFaq } from "@/lib/brokerage";
import { brokerageRequest } from "./brokerageClient";

function withDefaults(items: FaqItem[]) {
  const defaults = Object.entries(defaultQuestions).map(([id, question]) => ({
    id,
    question,
    answer: items.find((item) => item.id === id)?.answer ?? "",
  }));
  return [...defaults, ...items.filter((item) => !Object.hasOwn(defaultQuestions, item.id))];
}

export function BrokerageFaq({ tenantId, propertyId }: { tenantId: string; propertyId: string }) {
  const [saved, setSaved] = useState<PropertyFaq | null>(null);
  const [items, setItems] = useState<FaqItem[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const dirty = saved !== null && JSON.stringify(items) !== JSON.stringify(withDefaults(saved.items));

  useEffect(() => {
    const controller = new AbortController();
    void brokerageRequest<{ faq: PropertyFaq }>("faq", { tenantId, propertyId }, controller.signal)
      .then(({ faq }) => {
        setSaved(faq);
        setItems(withDefaults(faq.items));
      })
      .catch((failure: Error) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, [tenantId, propertyId]);

  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function change(id: string, edit: Partial<FaqItem>) {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...edit } : item)));
    setNotice("");
  }

  async function save() {
    if (!saved || saving) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const { faq } = await brokerageRequest<{ faq: PropertyFaq }>("save-faq", {
        tenantId,
        propertyId,
        items,
        revision: saved.revision,
      });
      setSaved(faq);
      setItems(withDefaults(faq.items));
      setNotice("Q&Aを保存しました");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Q&Aを保存できませんでした");
    } finally {
      setSaving(false);
    }
  }

  return (
    <details className="rounded-xl border border-slate-200 p-4">
      <summary className="cursor-pointer font-bold">
        よくあるQ&A
        {saved && <span className="ml-2 text-xs font-normal text-slate-600">({items.filter((item) => item.answer.trim()).length}/{items.length}件回答済み)</span>}
        {dirty && <span className="ml-2 text-xs font-semibold text-amber-800">未保存</span>}
      </summary>
      <div className="mt-3 space-y-3">
        <p className="text-xs text-slate-600">案内時や業者からよく聞かれる質問と回答を記録します。運営画面と社内共有リンクだけで閲覧できます。</p>
        {!saved && !error && <p className="text-sm text-slate-600">読み込み中…</p>}
        {saved && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <fieldset disabled={saving} className="min-w-0 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                {items.map((item, index) => (
                  <div key={item.id} className="min-w-0 rounded-lg bg-slate-50 p-3">
                    {Object.hasOwn(defaultQuestions, item.id) ? (
                      <label className="label">
                        {item.question}
                        <textarea
                          className="input mt-1"
                          rows={2}
                          maxLength={4000}
                          value={item.answer}
                          onChange={(event) => change(item.id, { answer: event.target.value })}
                        />
                      </label>
                    ) : (
                      <>
                        <label className="label">
                          質問
                          <input
                            className="input mt-1"
                            required
                            maxLength={150}
                            value={item.question}
                            autoFocus={index === items.length - 1 && !item.question}
                            onChange={(event) => change(item.id, { question: event.target.value })}
                          />
                        </label>
                        <label className="label">
                          回答
                          <textarea
                            className="input mt-1"
                            rows={2}
                            maxLength={4000}
                            value={item.answer}
                            onChange={(event) => change(item.id, { answer: event.target.value })}
                          />
                        </label>
                        <button
                          type="button"
                          className="text-xs text-slate-600 underline"
                          onClick={() => {
                            if ((item.question || item.answer) && !confirm("この質問と回答を削除しますか？")) return;
                            setItems((current) => current.filter((row) => row.id !== item.id));
                            setNotice("");
                          }}
                        >
                          この質問を削除
                        </button>
                      </>
                    )}
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={items.length >= 150}
                  onClick={() => {
                    setItems((current) => [...current, { id: crypto.randomUUID(), question: "", answer: "" }]);
                    setNotice("");
                  }}
                >
                  ＋ 質問を追加
                </button>
                <button className="btn-primary" disabled={!dirty}>
                  Q&Aを保存
                </button>
                {dirty && <span className="text-xs text-slate-600">未保存の変更があります</span>}
                {notice && (
                  <span role="status" className="text-sm text-teal-800">
                    {notice}
                  </span>
                )}
              </div>
            </fieldset>
          </form>
        )}
        {error && (
          <p role="alert" className="text-sm text-red-800">
            {error}
          </p>
        )}
      </div>
    </details>
  );
}
