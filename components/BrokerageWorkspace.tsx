"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Building2, Clipboard, Link2, LockKeyhole, Search } from "lucide-react";
import { currentStage, isFinishedStage, type Company, type ManagementData } from "@/lib/brokerage";
import { PropertyCard } from "./BrokerageCard";
import { BrokeragePropertyPanel } from "./BrokeragePropertyPanel";
import { BrokerageInstall } from "./BrokerageInstall";
import { BrokerageRequestError, brokerageReportTarget, brokerageRequest, setBrokerageLinkToken } from "./brokerageClient";

function leaveEditor() {
  return !document.querySelector('[data-report-dirty="true"], [data-faq-dirty="true"], [data-operations-dirty="true"], [data-advertising-dirty="true"]') ||
    confirm("未保存の変更を破棄して移動しますか？");
}

function Message({ error }: { error: string }) {
  return error ? (
    <p role="alert" className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-800">
      {error}
    </p>
  ) : null;
}

function PropertyList({
  data,
  token,
  staff,
  onRefresh,
  reportTarget,
}: {
  data: ManagementData;
  /** 会社用閲覧リンク（閲覧のみ）のトークン。 */
  token?: string;
  /** 社内共有リンクで開いた編集画面。 */
  staff?: boolean;
  onRefresh?: () => Promise<void>;
  reportTarget?: { propertyId: string; reportId: string };
}) {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(reportTarget?.propertyId ?? "");
  const [initialReportId, setInitialReportId] = useState(reportTarget?.reportId);
  const [hide, setHide] = useState(false);
  const position = useRef(0);
  const query = search.trim().toLocaleLowerCase("ja-JP");
  const visible = data.properties.filter(
    (property) =>
      (!hide || !isFinishedStage(currentStage(property))) &&
      `${property.title} ${property.address} ${property.reins_id || ""}`.toLocaleLowerCase("ja-JP").includes(query),
  );
  const property = data.properties.find((item) => item.id === selected);
  if (property)
    return (
      <div className="space-y-3">
        <button
          className="brokerage-print-hide btn-secondary"
          onClick={() => {
            if (!leaveEditor()) return;
            setSelected("");
            setInitialReportId(undefined);
            requestAnimationFrame(() => window.scrollTo(0, position.current));
          }}
        >
          ← 一覧に戻る
        </button>
        <BrokeragePropertyPanel
          key={property.id}
          property={property}
          tenantId={data.company.id}
          token={token}
          staff={staff}
          onRefresh={onRefresh}
          initialReportId={initialReportId}
        />
      </div>
    );

  return (
    <>
      <div className="brokerage-print-hide flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-950">預かり物件</h2>
          <p className="mt-1 text-sm text-slate-600">
            {data.company.name} · {visible.length} / {data.properties.length}件
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            className="h-4 w-4 accent-teal-800"
            checked={hide}
            onChange={(e) => setHide(e.target.checked)}
          />
          終了・契約済・決済済は非表示
        </label>
        <label className="relative block w-full sm:max-w-xs">
          <span className="sr-only">物件を検索</span>
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
          <input
            type="search"
            className="input pl-9"
            placeholder="物件名・住所・レインズ番号"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
      </div>
      {visible.length ? (
        <ul className="brokerage-print-hide grid gap-3 md:grid-cols-2">
          {visible.map((item) => (
            <PropertyCard
              key={item.id}
              item={item}
              tenantId={data.company.id}
              refresh={onRefresh}
              open={() => {
                position.current = window.scrollY;
                setSelected(item.id);
                window.scrollTo(0, 0);
              }}
            />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-600">
          {query || hide ? "条件に合う物件がありません。" : "この会社の登録物件はまだありません。"}
        </p>
      )}
    </>
  );
}

function ShareControls({ data, refresh }: { data: ManagementData; refresh: () => Promise<void> }) {
  const [path, setPath] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [days, setDays] = useState(30);
  const active = !!data.shareExpires && Date.parse(data.shareExpires) > Date.now();
  const expiry = data.shareExpires
    ? new Date(data.shareExpires).toLocaleString("ja-JP", {
        timeZone: "Asia/Tokyo",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "";
  const href = path ? window.location.origin + path : "";

  async function update(revoke: boolean) {
    if (
      active &&
      !confirm(
        revoke ? "この会社の閲覧リンクを失効させますか？" : "現在の閲覧リンクを失効させ、新しいリンクを発行しますか？",
      )
    )
      return;
    setBusy(true);
    setError("");
    setCopied(false);
    try {
      const result = await brokerageRequest<{ path?: string }>(revoke ? "revoke-share" : "issue-share", {
        tenantId: data.company.id,
        days,
      });
      setPath(result.path ?? "");
      await refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "閲覧リンクを更新できませんでした");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="brokerage-print-hide space-y-3 rounded-2xl border border-teal-100 bg-teal-50 p-4 sm:p-5"
      aria-label="会社用閲覧リンク"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-bold text-teal-950">
            <Link2 className="h-5 w-5" />
            会社用閲覧リンク
          </h2>
          <p className="mt-1 text-sm text-teal-950">
            {active ? `有効期限　${expiry}（日本時間）` : "有効なリンクはありません。"}
          </p>
          <p className="mt-1 text-xs text-teal-900">
            リンクを受け取った方が、この会社の物件と報告済みの報告書を閲覧できます。
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="label mb-0">
            有効期間
            <select
              className="input mt-1"
              value={days}
              onChange={(event) => setDays(Number(event.target.value))}
              disabled={busy}
            >
              <option value={7}>7日間</option>
              <option value={30}>30日間</option>
              <option value={90}>90日間</option>
            </select>
          </label>
          <button className="btn-primary" disabled={busy} onClick={() => void update(false)}>
            {active ? "新しいURLを発行" : "URLを発行"}
          </button>
          {active && (
            <button className="btn-secondary" disabled={busy} onClick={() => void update(true)}>
              失効
            </button>
          )}
        </div>
      </div>
      {href && (
        <div className="flex flex-wrap gap-2">
          <input
            aria-label="発行された会社用URL"
            className="input min-w-48 flex-1"
            value={href}
            readOnly
            onFocus={(event) => event.target.select()}
          />
          <button
            className="btn-secondary"
            onClick={() =>
              void navigator.clipboard
                .writeText(href)
                .then(() => setCopied(true))
                .catch(() => setError("URL欄からコピーしてください"))
            }
          >
            <Clipboard className="h-4 w-4" />
            {copied ? "コピー済み" : "コピー"}
          </button>
          <a href={href} target="_blank" rel="noopener noreferrer" className="btn-secondary">
            閲覧画面を開く
          </a>
        </div>
      )}
      <Message error={error} />
    </section>
  );
}

function StaffShareControls({ data, refresh }: { data: ManagementData; refresh: () => Promise<void> }) {
  const [path, setPath] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const active = !!data.staffShareIssued;
  const issued = data.staffShareIssued
    ? new Date(data.staffShareIssued).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "medium", timeStyle: "short" })
    : "";
  const href = path ? window.location.origin + path : "";

  async function update(revoke: boolean) {
    if (
      active &&
      !confirm(
        revoke
          ? "社内共有リンクを失効させますか？配布済みのURLは開けなくなります。"
          : "配布済みの社内共有リンクを失効させ、新しいリンクを発行しますか？",
      )
    )
      return;
    setBusy(true);
    setError("");
    setCopied(false);
    try {
      const result = await brokerageRequest<{ path?: string }>(revoke ? "revoke-staff-share" : "issue-staff-share", {
        tenantId: data.company.id,
      });
      setPath(result.path ?? "");
      await refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "社内共有リンクを更新できませんでした");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="brokerage-print-hide mt-3 space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:p-5"
      aria-label="社内共有リンク"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 max-w-2xl flex-1">
          <h2 className="flex items-center gap-2 font-bold text-amber-950">
            <Link2 className="h-5 w-5" />
            社内共有リンク
          </h2>
          <p className="mt-1 text-sm text-amber-950">
            {active ? `発行済み　${issued}（日本時間）・失効させるまで有効` : "有効なリンクはありません。"}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-amber-900">
            運営用アクセスキーなしで、この会社の物件を運営画面と同じように閲覧・編集できます（資料・連絡先・Q&Aを含む）。
            リンクの発行と失効、他社の物件、自動ログインは運営画面だけです。URLを知っている人は誰でも編集できるため、
            社内だけで共有し、外部に渡った可能性があるときは再発行してください。URLは発行時にだけ表示されます。
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <button className="btn-primary" disabled={busy} onClick={() => void update(false)}>
            {active ? "新しいURLを発行" : "URLを発行"}
          </button>
          {active && (
            <button className="btn-secondary" disabled={busy} onClick={() => void update(true)}>
              失効
            </button>
          )}
        </div>
      </div>
      {href && (
        <div className="flex flex-wrap gap-2">
          <input
            aria-label="発行された社内共有URL"
            className="input min-w-48 flex-1"
            value={href}
            readOnly
            onFocus={(event) => event.target.select()}
          />
          <button
            className="btn-secondary"
            onClick={() =>
              void navigator.clipboard
                .writeText(href)
                .then(() => setCopied(true))
                .catch(() => setError("URL欄からコピーしてください"))
            }
          >
            <Clipboard className="h-4 w-4" />
            {copied ? "コピー済み" : "コピー"}
          </button>
          <a href={href} target="_blank" rel="noopener noreferrer" className="btn-secondary">
            閲覧画面を開く
          </a>
        </div>
      )}
      <Message error={error} />
    </section>
  );
}

function Shell({ children, title, subtitle }: { children: React.ReactNode; title: string; subtitle: string }) {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-7 sm:px-8 sm:py-10">
      <header className="brokerage-print-hide flex flex-wrap items-center gap-4 border-b border-slate-200 pb-5">
        <div className="rounded-xl bg-teal-900 p-3 text-white">
          <Building2 className="h-6 w-6" />
        </div>
        <div>
          <p className="text-sm font-semibold text-teal-800">{subtitle}</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">{title}</h1>
        </div>
      </header>
      {children}
    </div>
  );
}

export function BrokerageWorkspace() {
  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [selected, setSelected] = useState("");
  const [data, setData] = useState<ManagementData | null>(null);
  const [key, setKey] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [reportTarget, setReportTarget] = useState<ReturnType<typeof brokerageReportTarget>>(null);

  // 運営画面は運営者Cookieで操作する。別ページで設定されたリンクのトークンは使わない（下の読み込みより先に実行）。
  useEffect(() => setBrokerageLinkToken(""), []);

  const loadCompanies = useCallback(async () => {
    const result = await brokerageRequest<{ companies: Company[] }>("companies");
    const target = brokerageReportTarget(window.location.search);
    const permitted = target && result.companies.some((company) => company.id === target.tenantId) ? target : null;
    setReportTarget(permitted);
    setCompanies(result.companies);
    setSelected((previous) =>
      permitted?.tenantId ?? (result.companies.some((company) => company.id === previous) ? previous : result.companies[0]?.id || ""),
    );
  }, []);

  useEffect(() => {
    void loadCompanies()
      .catch((failure) => {
        if (!(failure instanceof BrokerageRequestError && failure.status === 401)) setError(failure.message);
      })
      .finally(() => setLoading(false));
  }, [loadCompanies]);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    setError("");
    void brokerageRequest<{ data: ManagementData }>("company", { tenantId: selected }, controller.signal)
      .then((result) => setData(result.data))
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, [selected]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWorking(true);
    setError("");
    try {
      await brokerageRequest("login", { key });
      setKey("");
      await loadCompanies();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "運営画面を開けませんでした");
    } finally {
      setWorking(false);
    }
  }

  async function refresh() {
    const result = await brokerageRequest<{ data: ManagementData }>("company", { tenantId: selected });
    setData((current) => (current?.company.id === result.data.company.id ? result.data : current));
  }

  async function logout() {
    if (!leaveEditor()) return;
    try {
      await brokerageRequest("logout");
      setCompanies(null);
      setSelected("");
      setData(null);
      setError("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "ログアウトできませんでした");
    }
  }

  return (
    <Shell title="会社別・媒介管理" subtitle="BukkenLink">
      <BrokerageInstall />
      <Message error={error} />
      {loading ? (
        <p className="text-sm text-slate-600">読み込み中…</p>
      ) : companies === null ? (
        <form onSubmit={login} className="max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="flex items-center gap-2 font-bold">
            <LockKeyhole className="h-4 w-4 text-teal-700" />
            運営画面を開く
          </h2>
          <label className="label">
            運営用アクセスキー
            <input
              name="access-key"
              type="password"
              autoComplete="current-password"
              required
              className="input mt-1"
              value={key}
              onChange={(event) => setKey(event.target.value)}
            />
          </label>
          <button className="btn-primary" disabled={working}>
            開く
          </button>
        </form>
      ) : (
        <>
          <div className="brokerage-print-hide flex flex-wrap items-center justify-between gap-2">
            <nav aria-label="会社別の物件" className="flex flex-wrap gap-2">
              {companies.map((company) => (
                <button
                  type="button"
                  key={company.id}
                  onClick={() => {
                    if (selected !== company.id && leaveEditor()) {
                      setReportTarget(null);
                      setSelected(company.id);
                    }
                  }}
                  aria-current={selected === company.id ? "page" : undefined}
                  className={selected === company.id ? "btn bg-teal-900 text-white" : "btn-secondary"}
                >
                  {company.name}
                </button>
              ))}
            </nav>
            <button type="button" className="btn-ghost" onClick={() => void logout()}>
              運営画面からログアウト
            </button>
          </div>
          {!companies.length && <p className="text-sm text-slate-600">BukkenLinkに会社が登録されるとここに表示されます。</p>}
          {selected &&
            (data?.company.id === selected ? (
              <div key={selected} className="space-y-5">
                <details className="brokerage-print-hide">
                  <summary className="cursor-pointer text-sm font-semibold text-teal-800">閲覧リンクの管理（会社用・社内共有）</summary>
                  <ShareControls data={data} refresh={refresh} />
                  <StaffShareControls data={data} refresh={refresh} />
                </details>
                <PropertyList data={data} onRefresh={refresh} reportTarget={reportTarget?.tenantId === data.company.id ? reportTarget : undefined} />
              </div>
            ) : (
              !error && <p className="text-sm text-slate-600">会社の物件を読み込んでいます…</p>
            ))}
        </>
      )}
    </Shell>
  );
}

export function BrokerageCompanyView() {
  const [data, setData] = useState<ManagementData | null>(null);
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const share = window.location.hash.slice(1);
    if (!share) {
      setError("発行された閲覧リンクから開いてください");
      return;
    }
    // 以降の要求（社内共有リンクでは保存も含む）にこのリンクのトークンを付ける。
    setBrokerageLinkToken(share);
    void brokerageRequest<{ data: ManagementData }>("shared", {}, controller.signal)
      .then((result) => {
        setToken(share);
        setData(result.data);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => {
      controller.abort();
      setBrokerageLinkToken("");
    };
  }, []);

  async function refresh() {
    const result = await brokerageRequest<{ data: ManagementData }>("company");
    setData(result.data);
  }

  return (
    <Shell title={data?.company.name ?? "会社の物件確認"} subtitle={data?.staff ? "BukkenLink・社内共有" : "BukkenLink"}>
      <Message error={error} />
      {data ? (
        data.staff ? (
          <PropertyList data={data} staff onRefresh={refresh} />
        ) : (
          <PropertyList data={data} token={token} />
        )
      ) : (
        !error && <p className="text-sm text-slate-600">会社の物件を読み込んでいます…</p>
      )}
    </Shell>
  );
}
