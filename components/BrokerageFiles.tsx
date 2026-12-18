"use client";
import { useEffect, useState } from "react";
import { FileImage, Upload, X, ExternalLink } from "lucide-react";
import { categories, type Material } from "@/lib/brokerage";
import { brokerageRequest } from "./brokerageClient";

type Scope = { tenantId: string; propertyId: string };
async function raster(file: File, width: number) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  if (/\.pdf$/i.test(file.name)) {
    const base = "/brokerage-pdf/";
    const pdfjs: typeof import("pdfjs-dist") = await import(/* webpackIgnore: true */ base + "pdf.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = base + "worker.mjs";
    const doc = await pdfjs.getDocument({
      data: await file.arrayBuffer(),
      cMapUrl: base + "cmaps/",
      cMapPacked: true,
      wasmUrl: base + "wasm/",
      standardFontDataUrl: base + "standard_fonts/",
      isEvalSupported: false,
    }).promise;
    try {
      const page = await doc.getPage(1);
      const dim = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: width / Math.max(dim.width, dim.height) });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvas, viewport }).promise;
    } finally {
      await doc.destroy();
    }
  } else {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, width / Math.max(image.width, image.height));
    canvas.width = image.width * scale;
    canvas.height = image.height * scale;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
  }
  return canvas;
}

export async function graphImage(file: File) {
  const canvas = await raster(file, 1440);
  for (const q of [0.9, 0.75, 0.55, 0.35]) {
    const url = canvas.toDataURL("image/jpeg", q);
    if (url.length < 475000) return url;
  }
  throw new Error("グラフ部分だけに切り取ってください");
}
async function upload(scope: Scope, category: Material["category"], file: File) {
  if (file.size > 52428800 || !file.size) throw new Error("ファイルは1件50MB以内です");
  const files: Blob[] = [file];
  const preview = category === "competitor" && /\.(pdf|png|jpe?g|webp)$/i.test(file.name);
  if (category === "flyer" || preview) {
    const canvas = await raster(file, preview ? 560 : 1050);
    files.push(
      await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("図面を読み取れません"))), "image/jpeg", 0.85),
      ),
    );
  }
  const input = { ...scope, category, name: file.name, preview };
  const { fileId, urls } = await brokerageRequest<{ fileId: string; urls: string[] }>("material-start", input);
  for (const [i, url] of urls.entries()) {
    const data = new FormData();
    data.append("cacheControl", "0");
    data.append("", files[i]);
    const res = await fetch(url, {
      method: "PUT",
      body: data,
      headers: {
        "x-upsert": "false",
        ...(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ? { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY } : {}),
      },
      referrerPolicy: "no-referrer",
    });
    if (!res.ok) throw new Error("資料のアップロードに失敗しました");
  }
  await brokerageRequest("material-finish", { ...input, fileId });
}
function fileUrl(scope: Scope, fileId: string, thumb = false) {
  return brokerageRequest<{ url: string }>("material-open", { ...scope, fileId, thumb }).then((r) => r.url);
}
async function openFile(scope: Scope, id: string, onError: (e: string) => void) {
  const tab = window.open("about:blank", "_blank");
  if (tab) tab.opener = null;
  try {
    const url = await fileUrl(scope, id);
    if (tab) tab.location.replace(url);
    else window.location.assign(url);
  } catch (e) {
    tab?.close();
    onError((e as Error).message);
  }
}

export function Flyer({ scope, file, large = false }: { scope: Scope; file?: Material; large?: boolean }) {
  const [src, setSrc] = useState(""),
    [error, setError] = useState("");
  const [openError, setOpenError] = useState("");
  const { propertyId, tenantId } = scope;
  useEffect(() => {
    let active = true;
    setSrc("");
    setError("");
    setOpenError("");
    if (file)
      void fileUrl({ propertyId, tenantId }, file.id, true)
        .then((url) => {
          if (active) setSrc(url);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    return () => {
      active = false;
    };
  }, [propertyId, tenantId, file?.id]);
  const classes =
    "flex flex-col gap-1 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-500 " +
    (large ? "w-full h-64" : "h-24 w-28 sm:w-36 shrink-0");
  if (!file)
    return (
      <div className={classes}>
        <FileImage className="h-6 w-6" />
        図面未登録
      </div>
    );
  if (file.category === "competitor")
    return (
      <div className="min-w-0">
        <button type="button" onClick={() => { setOpenError(""); void openFile(scope, file.id, setOpenError); }}
          className="flex max-w-full items-center gap-3 rounded-lg border border-teal-200 bg-white p-2 text-left text-sm text-teal-900 hover:border-teal-700">
          {src ? <img src={src} onError={() => setSrc("")} alt="" className="h-20 w-28 shrink-0 rounded object-contain" /> :
            <FileImage className="h-6 w-6 shrink-0" />}
          <span className="min-w-0">
            <span className="flex items-center gap-1 font-semibold">
              {file.name.startsWith("REINS原図_") ? "レインズ原図を開く" :
                file.name.startsWith("REINS物件概要書_") ? "レインズ物件概要書を開く" : "資料を開く"} <ExternalLink className="h-4 w-4" />
            </span>
            <span className="mt-1 block break-all text-xs text-slate-500">{file.name}</span>
          </span>
        </button>
        {error && !src && <span className="text-xs text-slate-500">プレビューなし</span>}
        {openError && <span role="alert" className="text-xs text-red-700">{openError}</span>}
      </div>
    );
  return (
    <button
      type="button"
      aria-label="販売図面を表示"
      className={classes + " overflow-hidden hover:border-teal-600"}
      onClick={() => void openFile(scope, file.id, setError)}
    >
      {src ? <img src={src} className="h-full w-full object-contain" alt={file.name} /> : error || "図面を読込中"}
    </button>
  );
}

export function Materials({
  scope,
  files,
  category,
  refresh,
}: {
  scope: Scope;
  files: Material[];
  category: Material["category"];
  refresh: () => Promise<void>;
}) {
  const [link, setLink] = useState(""),
    [name, setName] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [drag, setDrag] = useState(false);
  const list = files.filter((f) => f.category === category),
    flyer = category === "flyer";
  async function work(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      try {
        await refresh();
      } catch {
        setError("登録状況を再読み込みしてください");
      }
      setBusy(false);
    }
  }
  function add(items: FileList) {
    const picked = Array.from(items);
    if (picked.length)
      void work(async () => {
        for (const file of picked) await upload(scope, category, file);
      });
  }
  return (
    <section className="min-w-0 space-y-3 rounded-xl border border-slate-200 p-4">
      <h3 className="font-bold">
        {categories[category]} <span className="text-xs text-slate-500">{list.length}件</span>
      </h3>
      {flyer && list.length > 0 && <Flyer large file={list[0]} scope={scope} />}
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          add(e.dataTransfer.files);
        }}
        className={
          "flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed p-3 text-center text-sm text-teal-800 hover:bg-teal-50 focus-within:ring " +
          (drag ? "border-teal-700 bg-teal-100" : "border-teal-400 bg-teal-50/30")
        }
      >
        <Upload className="mb-2 h-5 w-5" />
        {busy ? "処理中…" : "ドロップ または ファイル選択"}
        <span className="mt-1 text-xs text-slate-500">
          {flyer ? "PDF・画像　最新の1件を表紙に表示" : "PDF・画像・Office・ZIPなど"} ／ 50MBまで
        </span>
        <input
          disabled={busy}
          className="sr-only"
          type="file"
          multiple={!flyer}
          accept={flyer ? ".pdf,.png,.jpg,.jpeg,.webp" : undefined}
          aria-label={categories[category] + "を選択"}
          onChange={(e) => {
            if (e.target.files) add(e.target.files);
            e.target.value = "";
          }}
        />
      </label>
      {!flyer && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void work(async () => {
              await brokerageRequest("material-link", {
                ...scope,
                category,
                link,
                name: name.trim() || categories[category],
              });
              setLink("");
              setName("");
            });
          }}
        >
          <input
            required
            className="input"
            placeholder="Drive URL・フォルダのパス"
            aria-label={categories[category] + "のURLまたはパス"}
            value={link}
            onChange={(e) => setLink(e.target.value)}
          />
          <div className="flex gap-1">
            <input
              className="input min-w-0"
              placeholder="資料名（任意）"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <button disabled={busy} className="btn-secondary shrink-0">
              追加
            </button>
          </div>
        </form>
      )}
      {list.map((f) => (
        <div className="flex items-center justify-between gap-2 text-sm" key={f.id}>
          <div className="min-w-0 break-all text-teal-800">
            {!f.link ? (
              <button className="text-left underline" onClick={() => void openFile(scope, f.id, setError)}>
                {f.name}
              </button>
            ) : f.link.startsWith("https://") ? (
              <a className="underline" href={f.link} target="_blank" rel="noopener noreferrer">
                {f.name} <ExternalLink className="inline h-3 w-3" />
              </a>
            ) : (
              <button
                className="select-all text-left"
                title="パスをコピー"
                onClick={() =>
                  void navigator.clipboard.writeText(f.link!).catch(() => setError("パスを選択してコピーしてください"))
                }
              >
                {f.name} · {f.link}
              </button>
            )}
          </div>
          <button
            disabled={busy}
            className="shrink-0 text-slate-500"
            aria-label={f.name + "を削除"}
            onClick={() => {
              if (confirm(f.link ? "この参照を外しますか？" : "保管したファイルを削除しますか？"))
                void work(async () => {
                  await brokerageRequest("material-remove", { ...scope, fileId: f.id });
                });
            }}
          >
            <X size={16} />
          </button>
        </div>
      ))}
      {error && (
        <p role="alert" className="text-sm text-red-800">
          {error}
        </p>
      )}
    </section>
  );
}
