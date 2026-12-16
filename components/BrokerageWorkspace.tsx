"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Building2, Clipboard, Link2, LockKeyhole, Search } from "lucide-react";
import { currentStage, isFinishedStage, type Company, type ManagementData } from "@/lib/brokerage";
import { PropertyCard } from "./BrokerageCard";
import { BrokeragePropertyPanel } from "./BrokeragePropertyPanel";
import { BrokerageRequestError, brokerageRequest } from "./brokerageClient";

function leaveEditor() {
  return !document.querySelector('[data-report-dirty="true"], [data-faq-dirty="true"], [data-operations-dirty="true"]') ||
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
  onRefresh,
}: {
  data: ManagementData;
  token?: string;
  onRefresh?: () => Promise<void>;
}) {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");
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
          onRefresh={onRefresh}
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

  const loadCompanies = useCallback(async () => {
    const result = await brokerageRequest<{ companies: Company[] }>("companies");
    setCompanies(result.companies);
    setSelected((previous) =>
      result.companies.some((company) => company.id === previous) ? previous : result.companies[0]?.id || "",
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
                    if (selected !== company.id && leaveEditor()) setSelected(company.id);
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
                  <summary className="cursor-pointer text-sm font-semibold text-teal-800">会社用閲覧リンクの管理</summary>
                  <ShareControls data={data} refresh={refresh} />
                </details>
                <PropertyList data={data} onRefresh={refresh} />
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
      setError("会社用に発行された閲覧リンクから開いてください");
      return;
    }
    void brokerageRequest<{ data: ManagementData }>("shared", { token: share }, controller.signal)
      .then((result) => {
        setToken(share);
        setData(result.data);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, []);
  return (
    <Shell title={data?.company.name ?? "会社の物件確認"} subtitle="BukkenLink">
      <Message error={error} />
      {data ? (
        <PropertyList data={data} token={token} />
      ) : (
        !error && <p className="text-sm text-slate-600">会社の物件を読み込んでいます…</p>
      )}
    </Shell>
  );
}
