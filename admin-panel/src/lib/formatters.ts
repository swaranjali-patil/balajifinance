import type { Timestamp } from "firebase/firestore";
import type { EventKind, Loan, LoanEvent } from "../types/domain";
import type { UiLang } from "./i18nLabels";

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function formatInr(paise: number): string {
  return inrFormatter.format(paise / 100);
}

export function todayIst(): string {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
}

export function loanBalancePaise(loan: Loan): number {
  return loan.rows.reduce((sum, row) => sum + (row.paid ? 0 : row.amount), 0);
}

export function eventKey(loanId: string, index: number, kind: EventKind): string {
  return `${loanId}_${index}_${kind}`;
}

export function bounceStatusText(
  event: LoanEvent,
  events: Record<string, LoanEvent>,
  nowMs: number,
  lang: UiLang = "en",
): { label: string; expired: boolean; resolved: boolean } {
  if (event.kind === "paid") {
    return {
      label: lang === "mr" ? "प्राप्त" : "Received",
      expired: false,
      resolved: true,
    };
  }
  if (events[eventKey(event.loan, event.index, "paid")]) {
    return {
      label: lang === "mr" ? "निकाली" : "Resolved",
      expired: false,
      resolved: true,
    };
  }
  if (!event.created) {
    return {
      label: lang === "mr" ? "सिंक होत आहे" : "Syncing",
      expired: false,
      resolved: false,
    };
  }
  const remainingMinutes = Math.ceil(
    (event.created.toMillis() + event.hours * 3600000 - nowMs) / 60000,
  );
  if (remainingMinutes <= 0) {
    return {
      label: lang === "mr" ? "मुदत संपली" : "Review due",
      expired: true,
      resolved: false,
    };
  }
  const hrs = Math.floor(remainingMinutes / 60);
  const mins = remainingMinutes % 60;
  return {
    label:
      lang === "mr"
        ? `${hrs} तास ${mins} मि. शिल्लक`
        : `${hrs}h ${mins}m left`,
    expired: false,
    resolved: false,
  };
}

export function formatDateTimeIst(
  ts?: Timestamp | null,
  lang: UiLang = "en",
): string {
  if (!ts) return lang === "mr" ? "प्रलंबित" : "Pending";
  return ts.toDate().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>,
): void {
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(blob);
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(anchor.href);
}

function escapeXml(value: string | number): string {
  return String(value)
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export interface ExcelSheetData {
  name: string;
  headers: string[];
  rows: Array<Array<string | number>>;
}

export function buildExcelXmlWorkbook(sheets: ExcelSheetData[]): string {
  const sheetsXml = sheets
    .map((sheet) => {
      const safeName = escapeXml(sheet.name.slice(0, 31));
      const headerXml =
        "<Row>" +
        sheet.headers
          .map(
            (h) =>
              `<Cell><Data ss:Type="String">${escapeXml(h)}</Data></Cell>`,
          )
          .join("") +
        "</Row>";
      const rowsXml = sheet.rows
        .map(
          (row) =>
            "<Row>" +
            row
              .map((cell) => {
                const isNum = typeof cell === "number" && Number.isFinite(cell);
                return `<Cell><Data ss:Type="${isNum ? "Number" : "String"}">${escapeXml(cell)}</Data></Cell>`;
              })
              .join("") +
            "</Row>",
        )
        .join("");
      return `<Worksheet ss:Name="${safeName}"><Table>${headerXml}${rowsXml}</Table></Worksheet>`;
    })
    .join("");

  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
${sheetsXml}
</Workbook>`;
}

export function downloadExcelWorkbook(
  filename: string,
  sheets: ExcelSheetData[],
): void {
  const xml = buildExcelXmlWorkbook(sheets);
  const blob = new Blob([xml], {
    type: "application/vnd.ms-excel;charset=utf-8;",
  });
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(blob);
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(anchor.href);
}
