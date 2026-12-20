"use client";

import { useState } from "react";
import { advertisingPermissions, media, partnerMediumName, type PartnerAdvertising, type PartnerListing } from "@/lib/brokerage";
import { Mark } from "./BrokerageCard";
import { brokerageRequest } from "./brokerageClient";

export function BrokerageAdvertising({ advertising, tenantId, propertyId, refresh }: {
  advertising: PartnerAdvertising;
  tenantId: string;
  propertyId: string;
  refresh?: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<PartnerAdvertising | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function updateListing(index: number, changes: Partial<PartnerListing>) {
    setDraft((current) => current && {
      ...current,
      listings: current.listings.map((listing, i) => i === index ? { ...listing, ...changes } : listing),
    });
  }

  async function save() {
    if (!draft || !refresh || saving) return;
    setSaving(true);
    setError("");
    try {
      const { advertising: saved } = await brokerageRequest<{ advertising: PartnerAdvertising }>("save-partner-advertising", {
        tenantId, propertyId, advertising: draft, revision: draft.revision,
      });
      setDraft(saved);
      await refresh();
      setDraft(null);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section data-advertising-dirty={saving || (draft !== null && JSON.stringify(draft) !== JSON.stringify(advertising))}
      aria-label="他社広告掲載" className="space-y-3 rounded-xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="font-bold">他社広告掲載</h4>
        <span className={`badge ${advertising.permission === "allowed" ? "bg-teal-100 text-teal-900"
          : advertising.permission === "denied" ? "bg-red-100 text-red-900" : "bg-slate-100 text-slate-700"}`}>
          {advertisingPermissions[advertising.permission]}
        </span>
        {refresh && !draft && (
          <button type="button" className="btn-secondary ml-auto" onClick={() => { setError(""); setDraft(advertising); }}>
            他社広告を編集
          </button>
        )}
      </div>
      {draft ? (
        <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <fieldset disabled={saving} className="min-w-0 space-y-3">
            <label className="label sm:max-w-64">
              他社広告の可否
              <select className="input mt-1" value={draft.permission}
                onChange={(event) => setDraft({ ...draft, permission: event.target.value as PartnerAdvertising["permission"] })}>
                {Object.entries(advertisingPermissions).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
              </select>
            </label>
            {draft.listings.map((listing, index) => (
              <fieldset key={listing.id} className="grid min-w-0 gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-2">
                <legend className="px-1 text-xs font-semibold">他社掲載 {index + 1}</legend>
                <label className="label">
                  掲載会社名
                  <input required className="input mt-1" maxLength={160} value={listing.company}
                    onChange={(event) => updateListing(index, { company: event.target.value })} />
                </label>
                <label className="label">
                  掲載媒体
                  <select className="input mt-1" value={listing.medium}
                    onChange={(event) => updateListing(index, { medium: event.target.value as PartnerListing["medium"] })}>
                    {([...Object.keys(media), "other"] as PartnerListing["medium"][]).map((key) => (
                      <option key={key} value={key}>{partnerMediumName(key)}</option>
                    ))}
                  </select>
                </label>
                <label className="label sm:col-span-2">
                  公開URL
                  <input type="url" required className="input mt-1" maxLength={1800} value={listing.url}
                    onChange={(event) => updateListing(index, { url: event.target.value })} />
                </label>
                <button type="button" className="btn-ghost justify-self-start" aria-label={`他社掲載 ${index + 1} を削除`}
                  onClick={() => setDraft({ ...draft, listings: draft.listings.filter(({ id }) => id !== listing.id) })}>
                  この掲載を削除
                </button>
              </fieldset>
            ))}
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-secondary" disabled={draft.listings.length >= 50}
                onClick={() => setDraft({ ...draft, listings: [...draft.listings, { id: crypto.randomUUID(), company: "", medium: "suumo", url: "" }] })}>
                他社掲載を追加
              </button>
              <button className="btn-primary">{saving ? "保存中…" : "他社広告を保存"}</button>
              <button type="button" className="btn-ghost" onClick={() => { setError(""); setDraft(null); }}>取消</button>
            </div>
          </fieldset>
        </form>
      ) : advertising.listings.length ? (
        <ul className="space-y-2">
          {advertising.listings.map((listing) => (
            <li key={listing.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-slate-50 p-2 text-sm">
              {listing.medium !== "other" && <Mark medium={listing.medium} />}
              <strong className="break-words">{listing.company}</strong>
              <span>{partnerMediumName(listing.medium)}</span>
              <a className="font-medium text-teal-800 underline" href={listing.url} target="_blank" rel="noreferrer"
                aria-label={`${listing.company}の${partnerMediumName(listing.medium)}掲載を開く`}>公開URL ↗</a>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-600">登録された他社掲載はありません。</p>}
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
    </section>
  );
}
