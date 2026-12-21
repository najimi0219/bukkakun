import { competitionLines, daysInMetricReport, japanDay, media, metricNames, reportMediaSeries, type BrokerageReport } from "./brokerage";
import { blankReportForm, reportFormActivityFields } from "./brokerageReportForm";

type CellValue = string | number | null;
type Style = "title" | "subtitle" | "section" | "label" | "value";
export type SheetCell = { value: CellValue; width: number; style: Style; link?: "B3" | "D3" };
export type SheetRow = { cells: SheetCell[]; height?: number };
export const reportSheetWidths = [24, 38, 26, 24, 17];
export const reportSheetColors: Record<Style, { fill: string; font: string; bold: boolean }> = {
  title: { fill: "153844", font: "FFFFFF", bold: true },
  subtitle: { fill: "E9F3F2", font: "174E52", bold: true },
  section: { fill: "D9E9E8", font: "153844", bold: true },
  label: { fill: "F0F4F5", font: "38515B", bold: true },
  value: { fill: "FFFFFF", font: "17375C", bold: false },
};

const cell = (value: CellValue, style: Style = "value", width = 1): SheetCell => ({ value, style, width });
const row = (...cells: SheetCell[]): SheetRow => ({ cells });
const wide = (label: string, value: CellValue): SheetRow => {
  const lines = typeof value === "string" ? value.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 56)), 0) : 1;
  return { ...row(cell(label, "label"), cell(value, "value", 4)), height: Math.min(406, Math.max(22, lines * 15 + 7)) };
};
const pair = (left: string, value: CellValue, right: string, other: CellValue): SheetRow =>
  row(cell(left, "label"), cell(value), cell(right, "label"), cell(other, "value", 2));
const heading = (value: string, style: Style = "section"): SheetRow => ({ cells: [cell(value, style, 5)], height: style === "title" ? 34 : 24 });

export function brokerageReportSheet(report: BrokerageReport, subtitle = "販売活動報告"): SheetRow[] {
  const s = report.snapshot;
  const a = s.activity;
  const f = s.form ?? blankReportForm;
  const series = reportMediaSeries(report);
  const notes = a?.comment ?? "";
  const lines = notes.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 92)), 0);
  const date = report.delivered_on || japanDay(new Date(s.pdfAt || s.createdAt));
  const rows: SheetRow[] = [
    heading("業務処理状況報告書", "title"),
    heading(subtitle, "subtitle"),
    pair("集計開始日", report.period_start, "集計終了日", report.period_end),
    pair("報告日", date, "次回報告予定", s.nextReportOn ?? null),
    pair("宛名", f.recipient, "報告No.", f.number),
    heading("ご依頼の物件"),
    wide("物件名", s.property),
    wide("所在地", s.address),
    pair("媒介依頼価格（円）", s.price || null, "媒介の種類", s.mandateKind ?? null),
    pair("レインズ登録番号", f.registryNumber, "登録年月日", f.registryDate),
    wide("登録指定流通機構名", f.registryName),
    heading("報告会社"),
    wide("商号（名称）", s.company),
    wide("所在地", f.companyAddress),
    pair("代表者名", f.representative, "担当者名", f.agent),
    wide("電話番号", f.phone),
    heading("販売活動状況"),
    wide("PR媒体への掲示", series.filter(({ medium, channelStatus }) => medium !== "reins" && channelStatus === "listed")
      .map(({ medium }) => media[medium].name).join(" ／ ")),
    wide("情報誌（紙）等", f.printAdvertisingDates),
    wide("その他販売活動", reportFormActivityFields.filter(([key]) => f[key]).map(([, label]) => label).join("、")),
    heading("問い合わせ状況（件）"),
    pair("電話反響合計", a?.calls ?? a?.sheetPhone?.count ?? null, "個別メール", a?.emails ?? null),
    pair("顧客電話", f.customerCalls, "業者電話", f.agentCalls),
    pair("現地案内", a?.tours ?? null, "他社掲載経由", a?.partnerInquiryCount ?? null),
    heading("当社所見及び交渉経過連絡欄"),
    { cells: [cell(notes, "value", 5)], height: Math.min(406, Math.max(94, lines * 15 + 10)) },
    wide("その他の活動", a?.other ?? null),
    wide("他社掲載の状況", a?.partnerInquiryNotes ?? null),
    wide("前回からの継続案件", a?.ongoing ?? null),
  ];
  const days = daysInMetricReport({ from: report.period_start, to: report.period_end });
  const totals = series.flatMap(({ medium, summaries }) => summaries.map((summary) => ({ medium, ...summary })));
  if (totals.length) {
    rows.push(heading("媒体別の反響実績"),
      row(cell("集計期間", "label"), { ...cell(report.period_start), link: "B3" }, cell("～", "label"),
        { ...cell(report.period_end, "value", 2), link: "D3" }),
      row(...["媒体", "指標", "期間合計", "直前同日数", "取得状況"].map((value) => cell(value, "label"))),
      ...totals.map((t) => row(cell(media[t.medium].name), cell(metricNames[t.metric]),
        cell(t.total), cell(t.previous), cell(t.manual ? "手入力" : t.measured < days ? "一部取得" : null))));
  }
  if (s.competition?.checked) {
    rows.push(heading(`競合物件　${s.competition.checked} 確認`),
      ...competitionLines(s.competition).map((line) => ({ cells: [cell(line, "value", 5)], height: Math.max(26, Math.ceil(line.length / 90) * 16 + 7) })));
  }
  return rows;
}
