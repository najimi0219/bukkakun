import { PDFDocument } from "pdf-lib";
import { competitionLines, daysInMetricReport, japanDay, media, metricNames, reportGraphMetrics, reportMediaSeries, reportMetricTotal, reportPrMedia, type BrokerageReport } from "./brokerage";
import { blankReportForm, reportFormActivityFields } from "./brokerageReportForm";

const dateFormatter = new Intl.DateTimeFormat("ja-JP-u-ca-japanese", {
  era: "long", year: "numeric", month: "numeric", day: "numeric", timeZone: "Asia/Tokyo",
});
function japaneseDate(day: string) {
  if (!day) return "";
  const parts = dateFormatter.formatToParts(new Date(day + "T00:00:00+09:00"));
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return value("era") + " " + value("year") + " 年 " + value("month") + " 月 " + value("day") + " 日";
}
const number = (value: number | null | undefined) => value?.toLocaleString("ja-JP") ?? "";
const count = (value: number | null | undefined) => value == null ? "" : number(value) + " 件";
const left = 59, right = 783, width = right - left;

// The Japanese font is rendered on the device before the A4 page is embedded in the PDF.
export async function reportPdf(report: BrokerageReport) {
  await document.fonts.ready;
  const s = report.snapshot;
  const series = reportMediaSeries(report);
  const form = s.form ?? blankReportForm;
  const activity = s.activity;
  const created = japanDay(new Date(s.pdfAt || s.createdAt));
  const reportDay = report.delivered_on || created;
  const canvas = document.createElement("canvas");
  canvas.width = 1684;
  canvas.height = 2382;
  const g = canvas.getContext("2d")!;
  g.scale(2, 2);
  const pdf = await PDFDocument.create();
  pdf.setTitle("業務処理状況報告書　" + s.property);
  pdf.setAuthor(s.company);

  function font(size: number, bold = false) {
    g.font = (bold ? "bold " : "") + size + 'px "Yu Gothic","Meiryo","Hiragino Sans",sans-serif';
  }
  function text(value: string, x: number, y: number, size = 15,
    align: CanvasTextAlign = "left", bold = false, max = width, color = "#151515") {
    font(size, bold);
    g.fillStyle = color;
    g.textAlign = align;
    g.textBaseline = "middle";
    g.fillText(value, x, y, Math.max(1, max));
  }
  function line(x1: number, y1: number, x2: number, y2: number, color = "#333") {
    g.strokeStyle = color;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
  }
  function box(x: number, y: number, w: number, h: number) {
    g.strokeStyle = "#333";
    g.lineWidth = 0.9;
    g.strokeRect(x, y, w, h);
  }
  function cell(value: string, x: number, y: number, w: number, h: number,
    align: CanvasTextAlign = "left", size = 14, bold = false) {
    box(x, y, w, h);
    text(value, align === "center" ? x + w / 2 : align === "right" ? x + w - 8 : x + 8,
      y + h / 2, size, align, bold, w - 16);
  }
  function wrap(value: string, max: number, size: number) {
    font(size);
    return value.replace(/\r/g, "").split("\n").flatMap((paragraph) => {
      const lines: string[] = [];
      let current = "";
      for (const char of paragraph) {
        if (current && g.measureText(current + char).width > max) {
          lines.push(current);
          current = "";
        }
        current += char;
      }
      return [...lines, current];
    });
  }
  function clear() {
    g.fillStyle = "white";
    g.fillRect(0, 0, 842, 1191);
  }
  function emit() {
    const bytes = canvas.toDataURL("image/jpeg", 0.95);
    return pdf.embedJpg(bytes).then((image) =>
      pdf.addPage([595.28, 841.89]).drawImage(image, { x: 0, y: 0, width: 595.28, height: 841.89 }));
  }

  clear();
  text(japaneseDate(reportDay), right, 65, 18, "right");
  text(form.recipient, left, 119, 22, "left", false, 540);
  line(left, 136, left + 440, 136, "#656565");
  text("No.", right - 127, 121);
  text(number(form.number), right - 5, 121, 18, "right");
  line(right - 86, 136, right, 136);
  text("業務処理状況報告書", 421, 186, 42, "center", true);

  const greeting = [
    "当社をご利用いただき厚く御礼申し上げます。",
    "先にご依頼を承りました物件につきまして、その後の経過及び販売活動状況をご報告申し上げます。",
    ...(s.mandateKind === "専属専任媒介" || s.mandateKind === "専任媒介"
      ? ["この報告書は、媒介契約にもとづく当社の業務処理状況をお伝えするものです。"] : []),
    "ご依頼物件の契約が成立するよう努めてまいります。売却条件の変更やご相談がございましたら、お気軽にご連絡ください。",
  ];
  let y = 235;
  for (const paragraph of greeting) {
    for (const entry of wrap(paragraph, width - 14, 14)) {
      text(entry, left + 10, y, 14);
      y += 20;
    }
  }
  y = 341;
  for (const [label, value] of [
    ["商号（名称）", s.company], ["所在地", form.companyAddress],
    ["代表者名", form.representative], ["担当者名", form.agent], ["電話番号", form.phone],
  ]) {
    text(label, 327, y, 15, "center");
    text("：", 392, y, 15);
    text(value.replace(/\n/g, " "), 412, y, 15, "left", false, right - 412);
    y += 23;
  }
  text("報告対象期間　" + report.period_start + " ～ " + report.period_end, left, 470, 13);
  text(s.nextReportOn ? "次回報告予定　" + s.nextReportOn : "", right, 470, 13, "right");

  const propertyWidth = 511, priceWidth = width - propertyWidth;
  cell("ご 依 頼 の 物 件", left, 489, propertyWidth, 29, "center");
  cell("媒 介 依 頼 価 格", left + propertyWidth, 489, priceWidth, 29, "center");
  cell("物件名", left, 518, 74, 29, "center");
  cell(s.property, left + 74, 518, propertyWidth - 74, 29);
  cell("所在地", left, 547, 74, 28, "center");
  cell(s.address, left + 74, 547, propertyWidth - 74, 28);
  cell(s.price ? number(s.price) + " 円" : "", left + propertyWidth, 518, priceWidth, 57, "right", 22);

  const registry = [
    ["登録指定流通機構名", form.registryName, 275],
    ["登録年月日", japaneseDate(form.registryDate), 236],
    ["登録物件番号", form.registryNumber ? "No.  " + form.registryNumber : "", 213],
  ] as const;
  let x = left;
  for (const [label, value, w] of registry) {
    cell(label, x, 575, w, 28, "center");
    cell(value, x, 603, w, 30, "center");
    x += w;
  }

  const categoryWidth = 82, labelWidth = 162, valueX = left + categoryWidth + labelWidth;
  const otherChecks = reportFormActivityFields.map(([key, label]) => (form[key] ? "■ " : "□ ") + label).join("　・　");
  const activityDetails: string[] = [];
  const activityRows = [
    ["情報誌（紙）等", form.printAdvertisingDates],
    ["PR媒体への掲示", reportPrMedia(s.series, form.prMedia)],
    ["その他", activity?.other ?? ""],
  ].map(([label, value], index) => {
    const prefix = index === 2 ? otherChecks : "";
    const full = [prefix, value].filter(Boolean).join("　");
    if (wrap(full, right - valueX - 16, 14).length <= 1) return [label, full];
    activityDetails.push(label + "　" + value);
    return [label, [prefix, "詳細は所見欄を参照"].filter(Boolean).join("　")];
  });
  cell("販売活動状況", left, 633, categoryWidth, 84, "center", 12);
  for (const [index, [label, value]] of activityRows.entries()) {
    cell(label, left + categoryWidth, 633 + index * 28, labelWidth, 28);
    cell(value, valueX, 633 + index * 28, right - valueX, 28);
  }

  const inquiries = [
    ["顧客電話", count(form.customerCalls)],
    ["業者電話", count(form.agentCalls)],
    ["現地案内", count(activity?.tours)],
    ["他社掲載経由", count(activity?.partnerInquiryCount)],
    ["電話反響合計　 " + count(activity?.calls ?? activity?.sheetPhone?.count), "個別メール　 " + count(activity?.emails)],
  ];
  cell("折衝状況", left, 717, categoryWidth, 130, "center", 12);
  cell("問合せ状況", left + categoryWidth, 717, labelWidth, 130, "center");
  for (const [index, [label, value]] of inquiries.entries()) {
    const rowY = 717 + index * 26;
    cell(label, valueX, rowY, 203, 26);
    cell(value, valueX + 203, rowY, right - valueX - 203, 26);
  }

  const notes = [
    activity?.comment,
    ...activityDetails,
    activity?.ongoing && "前回からの継続案件　" + activity.ongoing,
  ].filter(Boolean).flatMap((value) => wrap(value!, width - 28, 14));
  cell("当社所見及び交渉経過連絡欄", left, 847, width, 29, "left", 15, true);
  box(left, 876, width, 260);
  const bodyLines = notes.length > 14 ? 13 : 14;
  notes.slice(0, bodyLines).forEach((note, index) => text(note, left + 12, 892 + index * 17, 14));
  const overflow = notes.slice(bodyLines);
  if (overflow.length) text("所見の続きは添付資料を参照", right - 12, 1118, 13, "right");
  text("※該当する活動を■で表示しています。", left, 1154, 11);
  await emit();

  let appendixPage = 0;
  function appendix() {
    clear();
    appendixPage++;
    text("添付資料　販売活動の反響と参考情報", left, 60, 27, "left", true);
    text(s.property + "　｜　" + report.period_start + " ～ " + report.period_end, left, 95);
    line(left, 116, right, 116);
    text(String(appendixPage + 1), right, 1149, 13, "right");
    y = 134;
  }
  async function reserve(h: number) {
    if (!appendixPage) appendix();
    if (y + h > 1119) {
      await emit();
      appendix();
    }
  }
  async function appendText(value: string, bold = false) {
    for (const row of wrap(value, width - 6, 14)) {
      await reserve(21);
      text(row, left + 3, y + 9, 14, "left", bold);
      y += 21;
    }
  }

  const graphs = series.map((row) => ({ row, metrics: reportGraphMetrics(row) }))
    .filter(({ row, metrics }) => row.channelStatus === "listed" || row.screenshot || metrics.length > 0);
  let pendingGraph = false;
  for (const [index, { row, metrics }] of graphs.entries()) {
    const panelWidth = (width - 14) / 2;
    const panelX = left + (index % 2) * (panelWidth + 14);
    if (index % 2 === 0) await reserve(185);
    box(panelX, y, panelWidth, 170);
    let chart: HTMLImageElement | undefined;
    if (row.screenshot) {
      const image = new Image();
      image.src = row.screenshot;
      try {
        await image.decode();
        chart = image;
      } catch {
        // A legacy image may not decode. The stored readings can still be plotted.
      }
    }
    const metric = metrics.includes("views") ? "views" : metrics[0];
    text(media[row.medium].name + (chart ? "　反響画面" : metric ? "　" + metricNames[metric] : ""), panelX + 10, y + 16, 14, "left", true);
    if (chart) {
      const scale = Math.min((panelWidth - 20) / chart.width, 118 / chart.height);
      g.drawImage(chart, panelX + (panelWidth - chart.width * scale) / 2, y + 29, chart.width * scale, chart.height * scale);
      if (row.screenshotFrom && row.screenshotTo)
        text(row.screenshotFrom + " ～ " + row.screenshotTo, panelX + 10, y + 157, 11);
    } else if (metric) {
      const peak = Math.max(1, ...row.days.map((day) => day.counts[metric] ?? 0));
      const origin = panelX + 10, plotWidth = panelWidth - 20, step = plotWidth / row.days.length;
      const bottom = y + 134;
      line(origin, bottom, origin + plotWidth, bottom, "#777");
      row.days.forEach((day, dayIndex) => {
        const value = day.counts[metric];
        const h = value === undefined ? 0 : Math.max(2, value * 87 / peak);
        const barWidth = Math.min(25, step * 0.66);
        const barX = origin + (dayIndex + 0.5) * step;
        g.fillStyle = "#155e58";
        if (h) g.fillRect(barX - barWidth / 2, bottom - h, barWidth, h);
        if (row.days.length <= 13) text(value === undefined ? "―" : number(value), barX, bottom - h - 8, 11, "center");
      });
      text(row.days[0]?.day ?? "", origin, y + 153, 11);
      if (row.days.length > 1) text(row.days.at(-1)?.day ?? "", origin + plotWidth, y + 153, 11, "right");
    } else {
      text("日別データ未取得", panelX + panelWidth / 2, y + 76, 17, "center", true, panelWidth - 20);
      text(report.period_start + " ～ " + report.period_end, panelX + panelWidth / 2, y + 106, 12, "center", false, panelWidth - 20);
    }
    pendingGraph = index % 2 === 0;
    if (!pendingGraph) y += 185;
  }
  if (pendingGraph) y += 185;

  const summaries = series.flatMap((row) => row.summaries.map((summary) => ({
    name: media[row.medium].name, summary,
  })));
  if (summaries.length) {
    const widths = [177, 187, 210, 150];
    const draw = (values: string[], heading = false) => {
      let start = left;
      values.forEach((value, index) => {
        cell(value, start, y, widths[index], 23, index > 1 && !heading ? "right" : "left", 13, heading);
        start += widths[index];
      });
      y += 23;
    };
    const head = ["媒体", "指標", "期間合計", "直前同日数"];
    const periodLabel = `集計期間　${report.period_start} ～ ${report.period_end}`;
    const days = daysInMetricReport({ from: report.period_start, to: report.period_end });
    const tableHeader = async () => {
      await appendText(periodLabel);
      draw(head, true);
    };
    await reserve(88);
    await appendText("媒体別の反響実績", true);
    await tableHeader();
    for (const { name, summary } of summaries) {
      const before = appendixPage;
      await reserve(23);
      if (appendixPage !== before) await tableHeader();
      draw([name, metricNames[summary.metric], reportMetricTotal(summary, days), number(summary.previous)]);
    }
    y += 7;
    await appendText("グラフの「―」は未取得の日です。反響画面は媒体の集計画面です。");
  }
  for (const [heading, value] of [["問い合わせの経過", activity?.inquiryNotes],
    ["他社掲載経由の問い合わせ状況", activity?.partnerInquiryNotes]] as const) {
    if (!value) continue;
    await reserve(50);
    await appendText(heading, true);
    await appendText(value);
  }
  if (overflow.length) {
    await reserve(50);
    await appendText("当社所見及び交渉経過連絡欄（続き）", true);
    for (const entry of overflow) await appendText(entry);
  }
  if (s.competition?.checked) {
    await reserve(50);
    await appendText("競合物件　" + s.competition.checked + " 確認", true);
    for (const entry of competitionLines(s.competition)) await appendText(entry);
  }
  if (appendixPage) await emit();
  return new Blob([new Uint8Array(await pdf.save())], { type: "application/pdf" });
}

export async function downloadReport(report: BrokerageReport) {
  const url = URL.createObjectURL(await reportPdf(report));
  const link = document.createElement("a");
  link.href = url;
  link.download = "業務処理状況報告書_" + report.snapshot.property.replace(/[\\/:*?"<>|]/g, "_") + "_" + report.period_end + ".pdf";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
