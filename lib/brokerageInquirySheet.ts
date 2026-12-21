import { BrokerageError, readCsv, shiftDay, validDay, type SheetPhone } from "./brokerage";

export const inquirySheetTenant = "a3485385-a822-4b05-bfa7-887486ecb256";
const sheetUrl = "https://docs.google.com/spreadsheets/d/1QlnTPUU0el9-O1Cy6oU7tAmj9B3j3050ZY-IWJ6Psc8";
export const inquirySheetCsvUrl = `${sheetUrl}/export?format=csv&gid=0`;
export const inquirySheetMaxSize = 1_000_000;
// The source's first daily row is 2025-10-01 and its displayed CSV dates omit the year.
const firstSheetDay = "2025-10-01";

// Only associate columns whose property identity has been confirmed. 西小岩 is shared by two records.
const columns = [
  ["f347ef3d-d89c-4ac4-bab0-3783c8e8b43d", "C", "ザ・パークハウスグラン神山町"],
  ["af86f8a0-4fae-5e97-8266-a8c6a0052877", "D", "グランスイート広尾"],
  ["2a5962d4-8f79-5337-b86e-e01256e6ca21", "E", "白馬別荘"],
  ["44c9be45-899a-5da1-bb7c-f821d799c9b1", "I", "軽井沢土地"],
  ["1f56568b-535a-5dbe-9e00-e0b93985858b", "M", "ワールドシティタワーズ キャピタルタワー"],
  ["346163d5-f419-5195-9afe-30ec35d6cb05", "P", "ザ札幌タワーズウェストタワー"],
  ["283dbf0e-93b6-5e9a-a599-d35fba7fcb53", "Q", "ソルフィエスタ横濱十日市場"],
  ["19b475dc-553c-519e-a6cb-39d73b9f19de", "R", "香椎駅前１丁目ビル"],
  ["3c63c77d-eb68-48b1-ae38-fdb73336f6ac", "S", "岐阜県岐阜市上芥見２９５ 土地"],
] as const;

export type InquirySheetReadings = Record<string, Record<string, number>>;
export type InquirySheetStatus = { importedAt: string | null; column: string | null };

export function inquirySheetHasProperty(property: string) {
  return columns.some(([id]) => id === property);
}

export function inquirySheetLink(column: string | null) {
  return `${sheetUrl}/edit#gid=0${column && /^[A-Z]{1,2}$/.test(column) ? `&range=${column}2` : ""}`;
}

export function inquirySheetColumn(property: string) {
  return columns.find(([id]) => id === property)?.[1] ?? null;
}

function heading(value: string) {
  return value.normalize("NFKC").replace(/\s+/g, "");
}

function columnName(index: number): string {
  const letter = String.fromCharCode(65 + index % 26);
  return index < 26 ? letter : columnName(Math.floor(index / 26) - 1) + letter;
}

function readingDay(value: string) {
  const parts = value.normalize("NFKC").match(/^(20\d{2})[\/年.-](\d{1,2})[\/月.-](\d{1,2})日?(?:\s*\([日月火水木金土](?:曜日)?\))?$/);
  if (!parts) return null;
  const day = [parts[1], parts[2].padStart(2, "0"), parts[3].padStart(2, "0")].join("-");
  return validDay(day) ? day : null;
}

function inquiryCount(value: string) {
  const match = value.normalize("NFKC").match(/^([0-9]{1,6})(?:\s*件)?(?:\s*\([\s\S]*\))?$/);
  return match ? Number(match[1]) : null;
}

export function readInquirySheet(input: unknown, today: string) {
  if (typeof input !== "string" || input.length > inquirySheetMaxSize) {
    throw new BrokerageError("問い合わせ数集計シートのCSVを1 MB以内で指定してください");
  }
  const rows = readCsv(input.replace(/^\uFEFF/, ""));
  const headings = columns.map(([, , name]) => heading(name));
  const headerIndex = rows.slice(0, 6).findIndex((row) => headings.every((name) => row.slice(1).some((cell) => heading(cell) === name)));
  if (headerIndex < 0 || rows.length > 4000 || rows[headerIndex].length > 100) {
    throw new BrokerageError("問い合わせ数集計シートの先頭タブ（gid=0）をCSVで指定してください");
  }
  const header = rows[headerIndex].map(heading);
  const readings: InquirySheetReadings = {};
  const propertyColumns: Record<string, string> = {};
  const indices = columns.map(([id], index) => {
    const name = headings[index];
    const i = header.indexOf(name, 1);
    if (header.lastIndexOf(name) !== i) throw new BrokerageError("同じ物件名の列が複数あります");
    readings[id] = {};
    propertyColumns[id] = columnName(i);
    return { id, i };
  });
  const days = new Set<string>();
  let previousDay: string | null = null;
  for (const row of rows.slice(headerIndex + 1)) {
    const label = row[0]?.normalize("NFKC") ?? "";
    const shortDate = label.match(/^(\d{1,2})月(\d{1,2})日$/);
    let day = readingDay(label);
    if (shortDate) {
      const expected: string = previousDay ? shiftDay(previousDay, 1) : firstSheetDay;
      const [, month, date] = expected.split("-");
      if (Number(month) !== Number(shortDate[1]) || Number(date) !== Number(shortDate[2])) {
        throw new BrokerageError("年のない日付を確認できません。先頭タブ全体をCSVでダウンロードしてください");
      }
      day = expected;
    } else if (!day) {
      if (previousDay && /^\d/.test(label)) throw new BrokerageError("集計シートの日付の形式を確認してください");
      continue;
    }
    previousDay = day;
    if (days.has(day)) throw new BrokerageError(`集計シートに重複した日付があります（${day}）`);
    days.add(day);
    if (day > today) continue;
    for (const { id, i } of indices) {
      const count = inquiryCount(row[i] ?? "");
      if (count !== null) readings[id][day] = count;
    }
  }
  if (!days.size || !Object.values(readings).some((dates) => Object.keys(dates).length)) {
    throw new BrokerageError("集計シートに取り込める日付と件数がありません");
  }
  return { readings, propertyColumns };
}

export function sheetPhoneForPeriod(readings: Record<string, number> | undefined, start: string, end: string, importedAt: string): SheetPhone | undefined {
  const entries = Object.entries(readings ?? {}).filter(([day]) => day >= start && day <= end);
  if (!entries.length) return undefined;
  return { count: entries.reduce((sum, [, count]) => sum + count, 0), days: entries.length, importedAt };
}
