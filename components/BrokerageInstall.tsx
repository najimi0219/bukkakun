"use client";

import { useEffect, useState } from "react";
import { Smartphone } from "lucide-react";

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function BrokerageInstall() {
  const [platform, setPlatform] = useState<"ios" | "android" | null>(null);
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)");
    const isAppleWebApp = (navigator as Navigator & { standalone?: boolean }).standalone;
    const { userAgent, maxTouchPoints } = navigator;
    const isAppleMobile = /iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
    setPlatform(isAppleMobile ? "ios" : /Android/i.test(userAgent) ? "android" : null);
    setInstalled(standalone.matches || isAppleWebApp === true);

    function ready(event: Event) {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    }
    function complete() {
      setInstalled(true);
      setPrompt(null);
    }
    window.addEventListener("beforeinstallprompt", ready);
    window.addEventListener("appinstalled", complete);
    return () => {
      window.removeEventListener("beforeinstallprompt", ready);
      window.removeEventListener("appinstalled", complete);
    };
  }, []);

  async function install() {
    if (!prompt) {
      setGuideOpen((open) => !open);
      return;
    }
    setPrompt(null);
    try {
      await prompt.prompt();
      const { outcome } = await prompt.userChoice;
      if (outcome === "accepted") setInstalled(true);
    } catch {
      setGuideOpen(true);
    }
  }

  if (installed || (!platform && !prompt && !guideOpen)) return null;

  return (
    <section className="brokerage-print-hide -mt-2 space-y-2">
      <button type="button" className="btn-secondary" aria-expanded={prompt ? undefined : guideOpen}
        aria-controls={prompt ? undefined : "brokerage-install-guide"} onClick={() => void install()}>
        <Smartphone className="h-4 w-4" aria-hidden="true" />
        ホーム画面に追加
      </button>
      <p id="brokerage-install-guide" hidden={!guideOpen}
        className="max-w-md rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
        {platform === "ios"
          ? "このページをSafariで開き、共有メニューから「ホーム画面に追加」を選んでください。「ウェブアプリとして開く」が表示されたらオンにして「追加」を押します。"
          : platform === "android"
            ? "このページをChromeで開き、右上の「︙」から「ホーム画面に追加」を選んでください。「インストール」または「追加」を押します。"
            : "ブラウザのメニューから「インストール」を選んでください。"}
      </p>
    </section>
  );
}
