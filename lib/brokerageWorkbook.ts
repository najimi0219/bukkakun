import { Workbook } from "exceljs";
import type { BrokerageReport } from "./brokerage";
import { brokerageReportSheet, reportSheetColors, reportSheetWidths } from "./brokerageSheet";

export async function downloadReportWorkbook(report: BrokerageReport) {
  const workbook = new Workbook();
  const tab = workbook.addWorksheet("媒介報告書", {
    views: [{ showGridLines: false }],
    pageSetup: { paperSize: 9, orientation: "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  tab.columns = reportSheetWidths.map((width) => ({ width }));

  brokerageReportSheet(report).forEach(({ cells, height }, index) => {
    const row = index + 1;
    tab.getRow(row).height = height ?? 22;
    let col = 1;
    for (const { value, width, style, link } of cells) {
      if (width > 1) tab.mergeCells(row, col, row, col + width - 1);
      const target = tab.getCell(row, col);
      target.value = link ? { formula: link, result: typeof value === "string" ? value : "" } : value;
      const colors = reportSheetColors[style];
      target.font = { name: "Meiryo", size: style === "title" ? 19 : 11, bold: colors.bold, color: { argb: `FF${colors.font}` } };
      target.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${colors.fill}` } };
      target.alignment = { vertical: "middle", wrapText: true, horizontal: typeof value === "number" ? "right" : "left" };
      target.border = { bottom: { style: "thin", color: { argb: "FFD7E3E5" } } };
      if (typeof value === "number") target.numFmt = "#,##0";
      col += width;
    }
  });

  const bytes = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `媒介報告書_${report.snapshot.property.replace(/[\\/:*?"<>|]/g, "_")}_${report.period_end}.xlsx`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
