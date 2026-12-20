import { PDFDocument } from "pdf-lib";
import { competitionLines, media, metricNames, type BrokerageReport, yen, japanDay } from "./brokerage";

// Keep Japanese glyphs on the device. Each A4 page is drawn at twice the layout resolution.
export async function downloadReport(report: BrokerageReport) {
  await document.fonts.ready;
  const pdf = await PDFDocument.create();
  const { snapshot: s } = report;
  pdf.setTitle("媒介報告書　" + s.property);
  pdf.setAuthor(s.company);
  const c = document.createElement("canvas");
  c.width = 1684;
  c.height = 2382;
  const g = c.getContext("2d")!;
  g.scale(2, 2);
  const ink = "#132e3a",
    green = "#006659",
    muted = "#45616c";
  let y = 0,
    page = 0;
  const pages: string[] = [];
  const font = (size: number, bold = false) => {
    g.font = (bold ? "bold " : "") + size + 'px "Yu Gothic","Meiryo","Hiragino Sans",sans-serif';
  };
  function label(text: string, x: number, top: number, size: number, color = ink, bold = false, max = 710) {
    font(size, bold);
    g.fillStyle = color;
    g.fillText(text, x, top, max);
  }
  function begin() {
    if (page) pages.push(c.toDataURL("image/jpeg", 0.94));
    page++;
    g.fillStyle = "white";
    g.fillRect(0, 0, 842, 1191);
    g.fillStyle = green;
    g.fillRect(60, 42, 722, 4);
    label(s.company, 60, 76, 16, green, true, 410);
    label(report.period_start + "   —   " + report.period_end, 535, 76, 16, muted);
    label("媒介報告書　／　" + s.property, 60, 1149, 14, muted, false, 600);
    label(String(page).padStart(2, "0"), 750, 1149, 14, muted);
    y = 106;
  }
  function space(h: number) {
    if (y + h > 1110) begin();
  }
  function paragraph(text: string, size = 16, color = ink, bold = false) {
    for (const part of text.split("\n")) {
      let line = "";
      const flush = () => {
        space(size + 10);
        label(line, 60, y + size, size, color, bold);
        y += size + 10;
        line = "";
      };
      font(size, bold);
      for (const char of part) {
        if (g.measureText(line + char).width > 716) {
          flush();
          font(size, bold);
        }
        line += char;
      }
      flush();
    }
    y += 4;
  }
  function heading(text: string, reserve = 60) {
    space(54 + reserve);
    y += 10;
    g.fillStyle = "#e6f4f0";
    g.fillRect(60, y, 722, 36);
    label(text, 74, y + 25, 18, green, true, 680);
    y += 47;
  }
  begin();
  paragraph("媒介報告書", 32, ink, true);
  paragraph(s.property + (s.price ? "　" + yen(s.price) : ""), 21, green, true);
  paragraph(s.address, 15, muted);
  paragraph(
    "作成日　" + japanDay(new Date(s.pdfAt || s.createdAt)) + "　　 次回報告予定　" + (s.nextReportOn || "未定"),
    15,
    muted,
  );
  const a = s.activity;
  if (a) {
    heading("販売活動のご報告");
    paragraph(
      "電話反響　" +
        (a.calls ?? "未記録") +
        "　　 個別メール　" +
        (a.emails ?? "未記録") +
        "　　 案内　" +
        (a.tours ?? "未記録"),
      17,
      green,
      true,
    );
    if (a.comment) paragraph(a.comment);
    if (a.other) paragraph("その他の活動　" + a.other);
    if (a.ongoing) paragraph("前回からの継続案件　" + a.ongoing);
    paragraph("他社掲載経由の問い合わせ状況　" + (a.partnerInquiryCount == null ? "件数未記録" : a.partnerInquiryCount + "件"), 15, green, true);
    if (a.partnerInquiryNotes) paragraph(a.partnerInquiryNotes, 15);
  }
  if (s.competition?.checked) {
    heading("競合物件　／　" + s.competition.checked + " 確認");
    for (const line of competitionLines(s.competition)) paragraph(line, 15);
  }
  for (const row of s.series) {
    const title = row.medium === "bukkenlink" ? "BukkenLinkへのお問い合わせ" : media[row.medium].name;
    heading(title, row.summaries.length * 29 + 90);
    if (row.summaries.length) {
      const columns = (cells: string[], header = false) => {
        space(29);
        cells.forEach((val, i) =>
          label(val, [68, 300, 470, 628][i], y + 19, header ? 14 : 16, header ? muted : ink, !header, 148),
        );
        g.fillStyle = "#dfe9e8";
        g.fillRect(60, y + 26, 722, 1);
        y += 29;
      };
      columns(["指標", "期間合計", "取得日数", "直前同日数"], true);
      row.summaries.forEach((r) =>
        columns([
          metricNames[r.metric],
          r.total.toLocaleString("ja-JP"),
          r.measured + " / " + row.days.length + "日",
          r.previous?.toLocaleString("ja-JP") ?? "比較なし",
        ]),
      );
      y += 7;
    }
    row.analysis.forEach((line) => paragraph(line, 14, muted));
    if (row.screenshot) {
      const img = new Image();
      img.src = row.screenshot;
      await img.decode();
      const scale = Math.min(720 / img.width, 410 / img.height);
      space(img.height * scale + 46);
      paragraph(title + "　反響画面" + (row.screenshotFrom && row.screenshotTo ? `　${row.screenshotFrom} ～ ${row.screenshotTo}` : ""), 14, green, true);
      g.drawImage(img, 60, y, img.width * scale, img.height * scale);
      y += img.height * scale + 12;
    } else if (row.days.length > 1 && row.summaries.length) {
      const metric = row.summaries.find((r) => r.metric === "views")?.metric || row.summaries[0].metric;
      const peak = Math.max(1, ...row.days.map((d) => d.counts[metric] ?? 0));
      space(168);
      paragraph(title + "　" + metricNames[metric] + "の日別推移（灰色は未取得）", 14, green, true);
      y += 16;
      const w = 716 / row.days.length;
      row.days.forEach((d, i) => {
        const value = d.counts[metric];
        g.fillStyle = value === undefined ? "#d6dee2" : green;
        const h = value === undefined ? 74 : Math.max(1, (74 * value) / peak);
        const width = Math.min(w * 0.82, 64),
          x = 60 + (i + 0.5) * w - width / 2;
        g.fillRect(x, y + 74 - h, width, h);
        if (row.days.length <= 15 && value !== undefined)
          label(String(value), x + width * 0.32, y + 68 - h, 13, ink, true, width);
      });
      label(report.period_start, 60, y + 94, 13, muted);
      label(report.period_end, 685, y + 94, 13, muted);
      y += 106;
    }
  }
  paragraph("各媒体で集計方法が異なるため、反響は媒体別に記載しています。当日の数値は集計時点のものです。", 13, muted);
  pages.push(c.toDataURL("image/jpeg", 0.94));
  for (const data of pages) {
    const image = await pdf.embedJpg(data);
    pdf.addPage([595.28, 841.89]).drawImage(image, { x: 0, y: 0, width: 595.28, height: 841.89 });
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([new Uint8Array(await pdf.save())], { type: "application/pdf" }));
  link.download = "媒介報告書_" + s.property.replace(/[\\/:*?"<>|]/g, "_") + "_" + report.period_end + ".pdf";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
