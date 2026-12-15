"use client";
import { useState } from "react";
import { type BrokerageProperty, type Rival, type Task, mandates, japanDay, competitorStatuses, yen } from "@/lib/brokerage";
type Props = { property: BrokerageProperty; busy: boolean; save: (patch: Record<string, unknown>) => Promise<boolean> };
export function Mandate({ property: p, busy, save }: Props) {
  return (
    <div className="space-y-4">
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save({ field: "mandate", ...Object.fromEntries(new FormData(e.currentTarget)) });
        }}
      >
        <label className="label sm:col-span-2">
          媒介の種類
          <select name="kind" className="input mt-1" defaultValue={p.mandate_kind || ""}>
            <option value="">未確認</option>
            {mandates.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <label className="label">
          媒介日
          <input name="start" className="input mt-1" type="date" defaultValue={p.mandate_start || ""} />
        </label>
        <label className="label">
          終了予定日
          <input name="end" className="input mt-1" type="date" defaultValue={p.mandate_end || ""} />
        </label>
        <button className="btn-secondary" disabled={busy}>
          媒介条件を保存
        </button>
      </form>
      <details className="text-sm">
        <summary className="cursor-pointer text-teal-800">価格変更履歴（{p.prices?.length ?? 0}）</summary>
        {p.prices?.map((row) => (
          <p key={row.at} className="mt-2">
            {japanDay(new Date(row.at))}　{yen(row.before)} → {yen(row.after)}
          </p>
        ))}
      </details>
    </div>
  );
}
export function CompetitionEditor({ property: p, busy, save }: Props) {
  const [items, setItems] = useState<Rival[]>(p.competition?.items ?? []);
  const [checked, setChecked] = useState(p.competition?.checked || "");
  function change(i: number, patch: Partial<Rival>) {
    setItems(items.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  }
  return (
    <form
      className="space-y-3 rounded-xl border border-slate-200 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save({ field: "competition", checked, items });
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">競合物件情報</h3>
        <label className="flex flex-wrap items-center gap-2 text-sm">
          最終確認日
          <input
            className="input w-auto"
            required
            type="date"
            max={japanDay()}
            value={checked}
            onChange={(e) => setChecked(e.target.value)}
          />
        </label>
      </div>
      <p className="text-xs leading-relaxed text-slate-600">
        報告書に載せる情報を入力してください。前回の報告と比較するには同じ行で状況を変更します。競合がない場合は確認日だけを保存できます。
      </p>
      {items.map((r, i) => (
        <div
          key={r.id}
          className="grid items-end gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1.2fr_2fr_auto]"
        >
          <label className="label">
            物件名
            <input
              className="input mt-1"
              required
              maxLength={120}
              value={r.name}
              onChange={(e) => change(i, { name: e.target.value })}
            />
          </label>
          <label className="label">
            募集価格（万円）
            <input
              className="input mt-1"
              type="number"
              min=".0001"
              step=".0001"
              defaultValue={r.price ? r.price / 10000 : ""}
              onChange={(e) => change(i, { price: e.target.value ? Math.round(+e.target.value * 10000) : null })}
            />
          </label>
          <label className="label">
            販売状況
            <select
              className="input mt-1"
              value={r.status}
              onChange={(e) => change(i, { status: e.target.value as Rival["status"] })}
            >
              {Object.entries(competitorStatuses).map(([k, v]) => (
                <option value={k} key={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="label">
            比較条件・補足
            <input
              className="input mt-1"
              maxLength={300}
              value={r.note}
              onChange={(e) => change(i, { note: e.target.value })}
            />
          </label>
          <button type="button" className="btn-ghost mb-1" onClick={() => setItems(items.filter((x) => x.id !== r.id))}>
            行を除く
          </button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-secondary"
          onClick={() =>
            setItems([...items, { id: crypto.randomUUID(), name: "", status: "active", price: null, note: "" }])
          }
        >
          ＋ 競合を追加
        </button>
        <button className="btn-primary" disabled={busy}>
          競合情報を保存
        </button>
      </div>
    </form>
  );
}
export function PropertyTasks({ property: p, busy, save }: Props) {
  const [text, setText] = useState(""),
    [due, setDue] = useState("");
  const tasks = p.tasks || [];
  const update = (items: Task[]) => save({ field: "tasks", items });
  return (
    <section className="space-y-3 rounded-xl border border-slate-200 p-4">
      <h3 className="font-bold">
        物件のToDo <span className="text-xs text-teal-800">未完了 {tasks.filter((t) => !t.done).length}件</span>
      </h3>
      {tasks.map((task, i) => (
        <div key={i} className="flex items-center gap-2 text-sm">
          <label
            className={
              "flex min-w-0 flex-1 items-center gap-2 break-all " + (task.done ? "text-slate-400 line-through" : "")
            }
          >
            <input
              type="checkbox"
              className="h-4 w-4 shrink-0 accent-teal-700"
              checked={task.done}
              disabled={busy}
              onChange={() => void update(tasks.map((t, j) => (i === j ? { ...t, done: !t.done } : t)))}
            />
            {task.text}
          </label>
          <span className={!task.done && task.due < japanDay() ? "text-red-700" : ""}>{task.due}</span>
          <button
            className="btn-ghost"
            disabled={busy}
            onClick={() => {
              if (confirm("このToDoを削除しますか？")) void update(tasks.filter((_, j) => i !== j));
            }}
          >
            削除
          </button>
        </div>
      ))}
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await update([...tasks, { text, due, done: false }])) {
            setText("");
            setDue("");
          }
        }}
      >
        <label className="label min-w-44 flex-1">
          対応内容
          <input
            className="input mt-1"
            required
            maxLength={300}
            value={text}
            placeholder="写真を撮る、クリーニング手配中"
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <label className="label">
          期限（任意）
          <input type="date" className="input mt-1" value={due} onChange={(e) => setDue(e.target.value)} />
        </label>
        <button className="btn-primary mb-1" disabled={busy}>
          ToDoを追加
        </button>
      </form>
    </section>
  );
}
