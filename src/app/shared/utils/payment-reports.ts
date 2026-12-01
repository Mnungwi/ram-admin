import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { brandAccent, drawFooterOnAllPages, drawLetterhead, getCompanyBrandingSync, loadCompanyLogo } from './pdf-letterhead';

// ============================================================================
// Ripoti za malipo (PDF + Excel) — mafundi, invoices za suppliers, expenses.
// Ripoti moja (ReportDef) inatengeneza PDF yenye letterhead ya kampuni na Excel
// yenye sheets zinazolingana, ili preview na download ziwe na data ile ile.
// ============================================================================

type RGB = [number, number, number];

export const REPORT_COLORS: Record<string, RGB> = {
  blue: [37, 99, 235],
  purple: [124, 58, 237],
  amber: [217, 119, 6],
  green: [22, 163, 74],
  red: [220, 38, 38],
  gray: [107, 114, 128],
  dark: [17, 24, 39],
};

export interface ReportCard {
  label: string;
  value: number;
  color?: RGB;
  /** default: pesa (TZS); 'count' = namba ya kawaida */
  kind?: 'money' | 'count';
}

export interface ReportSection {
  title: string;
  color?: RGB;
  head: string[];
  /** Thamani ghafi — namba zinabaki namba kwenye Excel, zinaumbizwa kwenye PDF */
  body: (string | number | null)[][];
  foot?: (string | number | null)[];
  /** index za safu zenye pesa (zinaumbizwa na kupangwa kulia) */
  moneyCols?: number[];
  emptyText?: string;
}

export interface ReportDef {
  title: string;
  subtitle: string;
  /** mistari midogo chini ya letterhead (mf. "Period: …", "Filters: …") */
  meta?: string[];
  cards?: ReportCard[];
  sections: ReportSection[];
  orientation?: 'portrait' | 'landscape';
  fileName: string; // bila extension
}

export const fmtMoney = (n: any): string =>
  (+n || 0).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });

export const fmtDate = (d: any): string => {
  if (!d) return '—';
  const dt = new Date(d);
  return isNaN(dt.getTime()) ? String(d) : dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const cellText = (v: any, money: boolean): string => {
  if (v === null || v === undefined || v === '') return money ? '' : '—';
  return money && typeof v === 'number' ? fmtMoney(v) : String(v);
};

/** Inatengeneza PDF ya ripoti (letterhead, kadi za muhtasari, majedwali). */
export async function buildReportPdf(def: ReportDef): Promise<jsPDF> {
  const doc = new jsPDF({ orientation: def.orientation || 'landscape' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;

  const logo = await loadCompanyLogo();
  let y = drawLetterhead(doc, { title: def.title.toUpperCase(), subtitle: def.subtitle, logoDataUrl: logo });

  // Meta
  if (def.meta?.length) {
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...REPORT_COLORS.gray);
    for (const line of def.meta) {
      doc.text(line, marginX, y);
      y += 4.5;
    }
    y += 2;
  }

  // Kadi za muhtasari
  const cards = def.cards || [];
  if (cards.length) {
    const gap = 4;
    const perRow = Math.min(cards.length, def.orientation === 'portrait' ? 3 : 5);
    const w = (contentWidth - gap * (perRow - 1)) / perRow;
    cards.forEach((c, i) => {
      const row = Math.floor(i / perRow);
      const col = i % perRow;
      const x = marginX + col * (w + gap);
      const cy = y + row * 26;
      doc.setFillColor(248, 250, 252);
      doc.roundedRect(x, cy, w, 22, 2, 2, 'F');
      doc.setFillColor(...(c.color || REPORT_COLORS.blue));
      doc.roundedRect(x, cy, 1.5, 22, 0, 0, 'F');
      doc.setFontSize(7);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...REPORT_COLORS.gray);
      doc.text(c.label.toUpperCase(), x + 5, cy + 8);
      doc.setFontSize(12);
      doc.setTextColor(...REPORT_COLORS.dark);
      doc.text(c.kind === 'count' ? String(c.value) : `${fmtMoney(c.value)} TZS`, x + 5, cy + 17);
    });
    y += Math.ceil(cards.length / perRow) * 26 + 6;
  }

  // Majedwali
  for (const s of def.sections) {
    if (y > pageHeight - 40) {
      doc.addPage();
      y = 20;
    }
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...REPORT_COLORS.dark);
    doc.text(s.title, marginX, y);
    y += 5;

    const money = new Set(s.moneyCols || []);
    const columnStyles: any = {};
    money.forEach((i) => (columnStyles[i] = { halign: 'right' }));

    const body = s.body.length
      ? s.body.map((r) => r.map((v, i) => cellText(v, money.has(i))))
      : [[{ content: s.emptyText || 'No records', colSpan: s.head.length, styles: { halign: 'center', textColor: REPORT_COLORS.gray } } as any]];

    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX },
      head: [s.head],
      body,
      foot: s.foot && s.body.length ? [s.foot.map((v, i) => cellText(v, money.has(i)))] : undefined,
      showFoot: 'lastPage',
      styles: { fontSize: 7.5, cellPadding: 2.2, textColor: REPORT_COLORS.dark, overflow: 'linebreak' },
      alternateRowStyles: { fillColor: [249, 250, 251] },
      headStyles: { fontSize: 7, fontStyle: 'bold', textColor: 255, fillColor: s.color || brandAccent() },
      footStyles: { fontStyle: 'bold', fillColor: [241, 245, 249], textColor: REPORT_COLORS.dark },
      columnStyles,
    });
    y = (doc as any).lastAutoTable.finalY + 10;
  }

  // Tarehe ya kutengeneza
  doc.setPage((doc as any).internal.getNumberOfPages());
  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'italic');
  doc.setTextColor(...REPORT_COLORS.gray);
  doc.text(`Generated on ${new Date().toLocaleString('en-GB')}`, marginX, Math.min(y, pageHeight - 18));

  drawFooterOnAllPages(doc);
  return doc;
}

/** Blob URL ya PDF kwa ajili ya preview (iframe). Kumbuka URL.revokeObjectURL baadaye. */
export async function buildReportPdfUrl(def: ReportDef): Promise<string> {
  const doc = await buildReportPdf(def);
  return URL.createObjectURL(doc.output('blob'));
}

export async function downloadReportPdf(def: ReportDef): Promise<void> {
  const doc = await buildReportPdf(def);
  doc.save(`${def.fileName}.pdf`);
}

/** Excel: sheet ya "Summary" + sheet moja kwa kila jedwali (namba zinabaki namba). */
export function downloadReportExcel(def: ReportDef): void {
  const wb = XLSX.utils.book_new();
  const b = getCompanyBrandingSync();
  const company = [b.address, b.phone, b.email, b.tin && `TIN ${b.tin}`].filter(Boolean).join('  |  ');
  const summary: any[][] = [[b.name.toUpperCase()], ...(company ? [[company]] : []), [], [def.title], [def.subtitle], ...(def.meta || []).map((m) => [m]), []];
  for (const c of def.cards || []) summary.push([c.label, c.value]);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summary), 'Summary');

  const used = new Set<string>(['Summary']);
  for (const s of def.sections) {
    const aoa: any[][] = [s.head, ...s.body.map((r) => r.map((v) => (v === null || v === undefined ? '' : v)))];
    if (s.foot && s.body.length) aoa.push(s.foot.map((v) => (v === null || v === undefined ? '' : v)));
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = s.head.map((h, i) => ({
      wch: Math.min(45, Math.max(h.length + 2, ...aoa.map((r) => String(r[i] ?? '').length + 2))),
    }));
    // Majina ya sheets: max 31, bila : \ / ? * [ ]
    let name = s.title.replace(/[:\\/?*[\]]/g, ' ').slice(0, 31).trim() || 'Sheet';
    let n = 2;
    while (used.has(name)) name = `${name.slice(0, 28)} ${n++}`;
    used.add(name);
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  XLSX.writeFile(wb, `${def.fileName}.xlsx`);
}

/** Jina salama la faili */
export const safeFileName = (s: string): string =>
  String(s || 'report').replace(/[^a-zA-Z0-9-_]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').toLowerCase();
