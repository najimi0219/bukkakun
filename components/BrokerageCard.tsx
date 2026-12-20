"use client";
import { useState } from "react";
import { ChevronRight, Globe2, Pencil } from "lucide-react";
import {
  type BrokerageProperty,
  type Medium,
  advertisingPermissions,
  emptyAdvertising,
  currentStage,
  isFinishedStage,
  stages,
  media,
  listingStatuses,
  propertyPriceLabel,
  japanDay,
  shiftDay,
} from "@/lib/brokerage";
import { brokerageRequest } from "./brokerageClient";
import { Flyer } from "./BrokerageFiles";

const marks: Record<Medium, [string, string]> = {
  reins: ["R", "bg-sky-700"],
  suumo: ["S", "bg-lime-700"],
  homes: ["H", "bg-orange-600"],
  athome: ["at", "bg-red-600"],
  kenbiya: ["健", "bg-indigo-700"],
  rakumachi: ["楽", "bg-rose-700"],
  realestate: ["RE", "bg-blue-900"],
  japanproperty: ["JP", "bg-red-800"],
  website: ["HP", "bg-teal-700"],
  yahoo: ["Y!", "bg-red-700"],
};

const cardListingStyles = {
  listed: "border-emerald-200 bg-emerald-50 text-emerald-900",
  configured: "border-sky-200 bg-sky-50 text-sky-900",
  draft: "border-slate-200 bg-slate-50 text-slate-700",
};
const cardListingOrder = ["listed", "configured", "draft"] as const;

export function Mark({ medium }: { medium: Medium }) {
  return (
    <span
      aria-hidden
      className={
        "inline-grid h-6 w-6 shrink-0 place-items-center rounded-md text-xs font-bold text-white " + marks[medium][1]
      }
    >
      {medium === "website" ? <Globe2 size={15} /> : marks[medium][0]}
    </span>
  );
}
export function PropertyCard({
  item,
  tenantId,
  refresh,
  open,
}: {
  item: BrokerageProperty;
  tenantId: string;
  refresh?: () => Promise<void>;
  open: () => void;
}) {
  const [price, setPrice] = useState(""),
    [busy, setBusy] = useState(false),
    [editing, setEditing] = useState(false),
    [error, setError] = useState("");
  const stage = currentStage(item),
    done = isFinishedStage(stage);
  const today = japanDay(),
    pending = item.tasks?.filter((t) => !t.done) || [];
  const end = item.mandate_end,
    scope = { tenantId, propertyId: item.id };
  const cardListings = cardListingOrder.flatMap((status) =>
    item.listings.filter((listing) => listing.status === status).map((listing) => ({ listing, status })),
  );
  const advertising = item.partnerAdvertising ?? emptyAdvertising;
  const partnerMedia = new Map<Medium, number>();
  for (const { medium } of advertising.listings) {
    if (medium !== "other" && medium !== "website") partnerMedia.set(medium, (partnerMedia.get(medium) ?? 0) + 1);
  }
  const website = item.listings.find(({ medium }) => medium === "website");
  const partnerWebsites = advertising.listings.filter(({ medium }) => medium === "website").length;
  const partnerOther = advertising.listings.filter(({ medium }) => medium === "other").length;
  async function save(field: string, value: string | number) {
    setBusy(true);
    setError("");
    try {
      await brokerageRequest("workspace", {
        ...scope,
        revision: item.revision ?? 0,
        field,
        value,
        before: field === "price" ? item.price : item.availability_status,
      });
      await refresh?.();
      if (field === "price") setEditing(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <li
      className={
        "min-w-0 rounded-2xl border border-slate-200 p-4 shadow-sm " +
        (done ? "bg-slate-200 text-slate-600 grayscale" : "bg-white hover:border-teal-500")
      }
    >
      <div className="flex items-start gap-3">
        {refresh && <Flyer scope={scope} file={item.files?.find((f) => f.category === "flyer")} />}
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={open}
            className="flex w-full items-start justify-between gap-1 break-words text-left font-bold hover:text-teal-800"
          >
            <span className="min-w-0">{item.title}</span>
            <ChevronRight size={18} className="shrink-0 text-teal-700" />
          </button>
          <p className="mt-1 break-words text-xs text-slate-600">{item.address}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {refresh ? (
              <select
                aria-label={item.title + "の販売状況"}
                className={
                  "rounded-md px-2 py-1 text-sm font-semibold " +
                  (stage === "available" ? "bg-teal-50 text-teal-900" : done ? "bg-slate-300" : "bg-amber-50 text-amber-900")
                }
                disabled={busy}
                value={stage ?? ""}
                onChange={(e) => void save("stage", e.target.value)}
              >
                {!stage && <option value="">未確認</option>}
                {Object.entries(stages).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            ) : (
              stage && <span className="text-sm font-semibold">{stages[stage]}</span>
            )}
            {!editing &&
              (refresh ? (
                <button
                  disabled={busy}
                  onClick={() => {
                    setEditing(true);
                    setPrice(String(item.price / 10000));
                  }}
                  className="inline-flex items-center gap-1 font-bold tabular-nums"
                  title="価格を修正"
                >
                  {propertyPriceLabel(item)} <Pencil size={13} />
                </button>
              ) : (
                <span className="font-bold tabular-nums">{propertyPriceLabel(item)}</span>
              ))}
          </div>
        </div>
      </div>
      {editing && (
        <form
          className="mt-2 flex flex-wrap items-center gap-2 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            void save("price", Math.round(Number(price) * 10000));
          }}
        >
          <input
            aria-label="販売価格（万円）"
            type="number"
            min="0.0001"
            step="0.0001"
            required
            className="input w-32"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
          万円
          <button className="btn-primary" disabled={busy}>
            価格を保存
          </button>
          <button className="btn-ghost" type="button" onClick={() => setEditing(false)}>
            取消
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-800">
          {error}
        </p>
      )}
      <ul aria-label="媒体の掲載状況" className="my-3 flex flex-wrap items-center gap-2">
        {cardListings.map(({ listing, status }) => {
            const label = (
              <>
                <Mark medium={listing.medium} />
                <span className="font-semibold">{media[listing.medium].name}</span>
                <span className="whitespace-nowrap">{listingStatuses[status]}</span>
              </>
            );
            const classes = `inline-flex flex-wrap items-center gap-1.5 rounded-lg border px-1.5 py-1 text-xs ${cardListingStyles[status]}`;
            return (
              <li key={listing.medium}>
                {status === "listed" && listing.listing_url ? (
                  <a
                    className={classes + " hover:underline"}
                    target="_blank"
                    rel="noopener noreferrer"
                    href={listing.listing_url}
                  >
                    {label}
                  </a>
                ) : (
                  <span className={classes}>{label}</span>
                )}
                {partnerMedia.has(listing.medium) && (
                  <p className="mt-0.5 text-center text-xs text-slate-600">他社掲載 {partnerMedia.get(listing.medium)}件</p>
                )}
              </li>
            );
          })}
        {!cardListings.some(({ listing }) => listing.medium === "website") && (
          <li className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-1.5 py-1 text-xs text-slate-600">
            <Mark medium="website" /> <b>自社HP</b> {listingStatuses[website?.status ?? "unknown"]}
          </li>
        )}
        {[...partnerMedia].filter(([medium]) => !cardListings.some(({ listing }) => listing.medium === medium))
          .map(([medium, count]) => (
            <li key={medium} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-1.5 py-1 text-xs">
              <Mark medium={medium} /> <b>{media[medium].name}</b> 他社掲載 {count}件
            </li>
          ))}
        {partnerWebsites > 0 && (
          <li className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-1.5 py-1 text-xs">
            <Mark medium="website" /> <b>他社HP</b> 他社掲載 {partnerWebsites}件
          </li>
        )}
        {partnerOther > 0 && <li className="text-xs text-slate-600">その他の他社掲載 {partnerOther}件</li>}
      </ul>
      <p className={`mb-3 text-xs font-semibold ${advertising.permission === "allowed" ? "text-teal-800"
        : advertising.permission === "denied" ? "text-red-800" : "text-slate-600"}`}>
        {advertisingPermissions[advertising.permission]}
      </p>
      <div className="space-y-2 border-t border-slate-200 pt-3 text-xs tabular-nums">
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          <b>{item.mandate_kind || "媒介種別未登録"}</b>
          <span>
            {item.mandate_start || "開始日未登録"} → {end || "終了予定日未登録"}
          </span>
          {!done && end && end <= shiftDay(today, 14) && (
            <strong className="text-amber-800">{end < today ? "媒介期限超過" : "媒介期限まで14日以内"}</strong>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>前回報告 {item.last_report_on || "未記録"}</span>
          <span className={!done && item.next_report_on && item.next_report_on <= today ? "font-bold text-red-800" : ""}>
            次回 {item.next_report_on || "未定"}
          </span>
          {!!pending.length && <span className="font-semibold text-amber-800">ToDo {pending.length}件</span>}
          <button onClick={open} className="ml-auto font-bold text-teal-800">
            詳細を開く →
          </button>
        </div>
      </div>
    </li>
  );
}
