"use client";

import { useEffect, useState } from "react";
import { japanDay, partnerMediumName, type PartnerListing } from "@/lib/brokerage";
import {
  emptyViewing, manualChannels, viewingMethods, viewingStatuses,
  type AgentInquiry, type ManualAgentInquiry, type ViewingDetails,
} from "@/lib/brokerageOperations";
import { INQUIRY_KIND_LABEL, INQUIRY_STATUS_LABEL } from "@/lib/types";
import { brokerageRequest } from "./brokerageClient";
import { BrokerageInquirySheet } from "./BrokerageInquirySheet";
import { inquirySheetTenant } from "@/lib/brokerageInquirySheet";

type Viewing = { details: ViewingDetails; revision: number };
type Operations = { viewing: Viewing; inquiries: AgentInquiry[] };

const viewingFields = [
  { key: "booking", label: "予約方法・受付窓口", maxLength: 300 },
  { key: "times", label: "案内可能な曜日・時間帯", maxLength: 300 },
  { key: "access", label: "集合場所・鍵の受け渡し", maxLength: 2000 },
  { key: "notes", label: "内見時の注意点", maxLength: 4000 },
] as const;
const agentFields = [
  { key: "companyName", label: "会社名", maxLength: 160, type: "text" },
  { key: "contactName", label: "担当者", maxLength: 160, type: "text" },
  { key: "phone", label: "電話番号", maxLength: 50, type: "tel" },
  { key: "email", label: "メールアドレス", maxLength: 254, type: "email" },
] as const;

function newInquiry(): AgentInquiry {
  return {
    id: crypto.randomUUID(), source: "manual", revision: 0, comment: "",
    details: { companyName: "", contactName: "", email: "", phone: "", receivedOn: japanDay(), channel: "phone", kind: "other" },
  };
}

function receivedOn(inquiry: AgentInquiry) {
  return inquiry.source === "manual" ? inquiry.details.receivedOn : japanDay(new Date(inquiry.details.created_at));
}

function inquiryOrder(a: AgentInquiry, b: AgentInquiry) {
  return receivedOn(b).localeCompare(receivedOn(a)) ||
    (b.source === "form" ? b.details.created_at : "").localeCompare(a.source === "form" ? a.details.created_at : "") ||
    a.id.localeCompare(b.id);
}

function inquiryCompany(inquiry: AgentInquiry) {
  return (inquiry.source === "manual" ? inquiry.details.companyName : inquiry.details.company_name) || "会社名未記入";
}

function AgentSummary({ inquiry }: { inquiry: AgentInquiry }) {
  const { details } = inquiry;
  const contact = inquiry.source === "manual" ? inquiry.details.contactName : inquiry.details.contact_name;
  const origin = inquiry.source === "manual" ? manualChannels[inquiry.details.channel] : "BukkenLinkフォーム";
  const partner = inquiry.source === "manual" ? inquiry.details.partnerListing : undefined;
  return (
    <>
      <p className="font-semibold break-words">{inquiryCompany(inquiry)}{contact && <span className="ms-2 font-normal">{contact}</span>}</p>
      <p className="text-xs text-slate-600">
        {receivedOn(inquiry)} ・ {origin} ・ {details.kind ? INQUIRY_KIND_LABEL[details.kind] : "その他"}
        {inquiry.source === "form" && INQUIRY_STATUS_LABEL[inquiry.details.status] && ` ・ ${INQUIRY_STATUS_LABEL[inquiry.details.status]}`}
      </p>
      {partner && <p className="text-xs text-teal-800">他社掲載経由　{partner.company}・{partnerMediumName(partner.medium)}</p>}
      {(details.phone || details.email) && (
        <p className="flex flex-wrap gap-x-4 gap-y-1 break-all text-sm text-slate-700">
          {details.phone && <span>{details.phone}</span>}
          {details.email && <span>{details.email}</span>}
        </p>
      )}
      {inquiry.source === "form" && (inquiry.details.message || inquiry.details.viewing_preferred_at || inquiry.details.viewing_method) && (
        <details className="mt-2 text-sm text-slate-700">
          <summary className="cursor-pointer font-medium">問い合わせ内容</summary>
          {inquiry.details.viewing_preferred_at && <p>内見希望日時 {inquiry.details.viewing_preferred_at}</p>}
          {inquiry.details.viewing_method && <p>希望する内見方法 {viewingMethods[inquiry.details.viewing_method]}</p>}
          {inquiry.details.message && <p className="whitespace-pre-wrap break-words">{inquiry.details.message}</p>}
        </details>
      )}
    </>
  );
}

function PartnerInquirySource({ listings, value, onChange }: {
  listings: PartnerListing[];
  value: ManualAgentInquiry["partnerListing"];
  onChange: (value: ManualAgentInquiry["partnerListing"]) => void;
}) {
  const options = new Map(listings.map(({ company, medium }) => [JSON.stringify([company, medium]), { company, medium }]));
  const selected = value ? JSON.stringify([value.company, value.medium]) : "";
  if (selected && value && !options.has(selected)) options.set(selected, value);
  if (!options.size) return null;
  return (
    <label className="label sm:col-span-2">
      他社掲載経由
      <select className="input mt-1" value={selected} onChange={(event) => onChange(options.get(event.target.value))}>
        <option value="">指定なし</option>
        {[...options].map(([key, item]) => (
          <option key={key} value={key}>{item.company}・{partnerMediumName(item.medium)}</option>
        ))}
      </select>
    </label>
  );
}

export function BrokerageOperations({ tenantId, propertyId, partnerListings }: {
  tenantId: string;
  propertyId: string;
  partnerListings: PartnerListing[];
}) {
  const [data, setData] = useState<Operations | null>(null);
  const [loadError, setLoadError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [viewing, setViewing] = useState<ViewingDetails>(emptyViewing);
  const [agent, setAgent] = useState<AgentInquiry | null>(null);
  const [savingViewing, setSavingViewing] = useState(false);
  const [savingAgent, setSavingAgent] = useState(false);
  const [viewFeedback, setViewFeedback] = useState({ error: "", notice: "" });
  const [agentFeedback, setAgentFeedback] = useState({ error: "", notice: "" });
  const viewingDirty = data !== null && JSON.stringify(viewing) !== JSON.stringify(data.viewing.details);
  const originalAgent = agent && data?.inquiries.find((inquiry) => inquiry.id === agent.id);
  const agentDirty = agent !== null && JSON.stringify(agent) !== JSON.stringify(originalAgent);
  const dirty = viewingDirty || agentDirty;

  useEffect(() => {
    const controller = new AbortController();
    void brokerageRequest<Operations>("property-operations", { tenantId, propertyId }, controller.signal)
      .then((result) => {
        setData(result);
        setViewing(result.viewing.details);
      })
      .catch((failure: Error) => {
        if (!controller.signal.aborted) setLoadError(failure.message);
      });
    return () => controller.abort();
  }, [tenantId, propertyId, refresh]);

  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function saveViewing() {
    if (!data || savingViewing || !viewingDirty) return;
    setSavingViewing(true);
    setViewFeedback({ error: "", notice: "" });
    try {
      const result = await brokerageRequest<{ viewing: Viewing }>("save-viewing-operations", {
        tenantId, propertyId, details: viewing, revision: data.viewing.revision,
      });
      setData((current) => current && { ...current, viewing: result.viewing });
      setViewing(result.viewing.details);
      setViewFeedback({ error: "", notice: "内見情報を保存しました" });
    } catch (failure) {
      setViewFeedback({ error: failure instanceof Error ? failure.message : "内見情報を保存できませんでした", notice: "" });
    } finally {
      setSavingViewing(false);
    }
  }

  function editAgent(inquiry: AgentInquiry | null) {
    if (savingAgent || (agentDirty && !window.confirm("問い合わせ業者の未保存の変更を破棄しますか？"))) return;
    setAgent(inquiry);
    setAgentFeedback({ error: "", notice: "" });
  }

  function changeManual(update: Partial<ManualAgentInquiry>) {
    setAgent((current) => current?.source === "manual" ? { ...current, details: { ...current.details, ...update } } : current);
  }

  async function saveAgent() {
    if (!agent || savingAgent || !agentDirty) return;
    setSavingAgent(true);
    setAgentFeedback({ error: "", notice: "" });
    try {
      const { entry } = await brokerageRequest<{ entry: AgentInquiry }>("save-agent-inquiry", {
        tenantId, propertyId, inquiryId: agent.id, source: agent.source, revision: agent.revision, comment: agent.comment,
        details: agent.source === "manual" ? agent.details : undefined,
      });
      setData((current) => current && { ...current, inquiries: [...current.inquiries.filter((row) => row.id !== entry.id), entry] });
      setAgent(null);
      setAgentFeedback({ error: "", notice: "問い合わせ業者の情報を保存しました" });
    } catch (failure) {
      setAgentFeedback({ error: failure instanceof Error ? failure.message : "業者情報を保存できませんでした", notice: "" });
    } finally {
      setSavingAgent(false);
    }
  }

  if (!data) {
    return (
      <section className="rounded-xl border border-slate-200 p-4" aria-label="内見方法と問い合わせ業者一覧">
        {loadError ? (
          <>
            <p role="alert" className="mb-2 text-sm text-red-800">内見情報と問い合わせ一覧を読み込めませんでした。{loadError}</p>
            <button type="button" className="btn-secondary" onClick={() => { setLoadError(""); setRefresh((count) => count + 1); }}>
              再読み込み
            </button>
          </>
        ) : <p role="status" className="text-sm text-slate-600">内見情報と問い合わせ一覧を読み込み中…</p>}
      </section>
    );
  }

  return (
    <div data-operations-dirty={dirty} className="space-y-5">
      <section aria-labelledby="brokerage-viewing-title" className="space-y-3 rounded-xl border border-slate-200 p-4">
        <h3 id="brokerage-viewing-title" className="font-bold">内見方法</h3>
        <p className="text-xs text-slate-600">運営画面と社内共有リンクだけで閲覧できる案内情報です。</p>
        <form onSubmit={(event) => { event.preventDefault(); void saveViewing(); }}>
          <fieldset disabled={savingViewing} className="min-w-0 space-y-3">
            <label className="label sm:max-w-56">
              受付状況
              <select className="input mt-1" value={viewing.status}
                onChange={(event) => setViewing({ ...viewing, status: event.target.value as ViewingDetails["status"] })}>
                <option value="">未設定</option>
                {Object.entries(viewingStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <fieldset className="flex flex-wrap gap-x-4 gap-y-2">
              <legend className="mb-1 text-sm font-medium">案内方法</legend>
              {(Object.keys(viewingMethods) as ViewingDetails["methods"]).map((method) => (
                <label key={method} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={viewing.methods.includes(method)}
                    onChange={(event) => setViewing({ ...viewing,
                      methods: event.target.checked ? [...viewing.methods, method] : viewing.methods.filter((value) => value !== method),
                    })} />
                  {viewingMethods[method]}
                </label>
              ))}
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-2">
              {viewingFields.map(({ key, label, maxLength }) => (
                <label key={key} className="label">
                  {label}
                  <textarea className="input mt-1" rows={2} maxLength={maxLength} value={viewing[key]}
                    onChange={(event) => {
                      setViewing({ ...viewing, [key]: event.target.value });
                      setViewFeedback({ error: "", notice: "" });
                    }} />
                </label>
              ))}
            </div>
            <button className="btn-primary" disabled={!viewingDirty}>{savingViewing ? "保存中…" : "内見情報を保存"}</button>
          </fieldset>
        </form>
        {viewFeedback.error && <p role="alert" className="text-sm text-red-800">{viewFeedback.error}</p>}
        {viewFeedback.notice && !viewingDirty && <p role="status" className="text-sm text-teal-800">{viewFeedback.notice}</p>}
      </section>

      <section aria-labelledby="brokerage-inquiries-title" className="space-y-3 rounded-xl border border-slate-200 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="brokerage-inquiries-title" className="font-bold">問い合わせ業者一覧</h3>
          <button type="button" className="btn-secondary" disabled={savingAgent} onClick={() => editAgent(newInquiry())}>
            問い合わせ業者を追加
          </button>
        </div>
        <p className="text-xs text-slate-600">この物件のBukkenLinkフォームからの問い合わせと、電話・メールなどで受けた問い合わせを確認できます。</p>
        {tenantId === inquirySheetTenant && <BrokerageInquirySheet key={propertyId} tenantId={tenantId} propertyId={propertyId} />}
        {agent && (
          <form aria-labelledby="brokerage-agent-title" className="rounded-lg border border-teal-200 bg-teal-50/40 p-3"
            onSubmit={(event) => { event.preventDefault(); void saveAgent(); }}>
            <h4 id="brokerage-agent-title" className="mb-3 text-sm font-semibold">
              {agent.source === "manual" && agent.revision === 0 ? "問い合わせ業者を追加" : `${inquiryCompany(agent)}の問い合わせを編集`}
            </h4>
            <fieldset disabled={savingAgent} className="min-w-0 space-y-3">
              {agent.source === "manual" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {agentFields.map(({ key, label, type, maxLength }) => (
                    <label key={key} className="label">
                      {label}
                      <input type={type} required={key === "companyName"} className="input mt-1" maxLength={maxLength}
                        value={agent.details[key]} onChange={(event) => changeManual({ [key]: event.target.value })} />
                    </label>
                  ))}
                  <label className="label">
                    問い合わせ日
                    <input type="date" required className="input mt-1" max={japanDay()} value={agent.details.receivedOn}
                      onChange={(event) => changeManual({ receivedOn: event.target.value })} />
                  </label>
                  <label className="label">
                    受付経路
                    <select className="input mt-1" value={agent.details.channel}
                      onChange={(event) => changeManual({ channel: event.target.value as ManualAgentInquiry["channel"] })}>
                      {Object.entries(manualChannels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </label>
                  <label className="label">
                    問い合わせ種別
                    <select className="input mt-1" value={agent.details.kind}
                      onChange={(event) => changeManual({ kind: event.target.value as ManualAgentInquiry["kind"] })}>
                      {Object.entries(INQUIRY_KIND_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </label>
                  <PartnerInquirySource listings={partnerListings} value={agent.details.partnerListing}
                    onChange={(partnerListing) => changeManual({ partnerListing })} />
                </div>
              )}
              <label className="label">
                業者コメント
                <textarea className="input mt-1" rows={3} maxLength={4000} value={agent.comment}
                  placeholder="問い合わせ内容、対応状況、次回の連絡など"
                  onChange={(event) => setAgent({ ...agent, comment: event.target.value })} />
              </label>
              <div className="flex flex-wrap gap-2">
                <button className="btn-primary" disabled={!agentDirty}>{savingAgent ? "保存中…" : "業者情報を保存"}</button>
                <button type="button" className="btn-secondary" onClick={() => editAgent(null)}>キャンセル</button>
              </div>
            </fieldset>
            {agentFeedback.error && <p role="alert" className="mt-2 text-sm text-red-800">{agentFeedback.error}</p>}
          </form>
        )}
        {agentFeedback.notice && <p role="status" className="text-sm text-teal-800">{agentFeedback.notice}</p>}
        {data.inquiries.length ? (
          <ul className="space-y-2">
            {[...data.inquiries].sort(inquiryOrder).map((inquiry) => (
              <li key={inquiry.id} className="rounded-lg bg-slate-50 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1"><AgentSummary inquiry={inquiry} /></div>
                  <button type="button" className="btn-secondary" disabled={savingAgent || agent?.id === inquiry.id}
                    aria-label={`${inquiryCompany(inquiry)}の${inquiry.source === "manual" ? "業者情報" : "コメント"}を編集`}
                    onClick={() => editAgent(inquiry)}>
                    {inquiry.source === "manual" ? "業者情報を編集" : "コメントを編集"}
                  </button>
                </div>
                {inquiry.comment && <p className="mt-2 whitespace-pre-wrap break-words border-t border-slate-200 pt-2 text-sm text-slate-800">
                  <span className="me-2 font-medium">コメント</span>{inquiry.comment}
                </p>}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-slate-600">この物件の問い合わせはまだありません。</p>}
      </section>
    </div>
  );
}
