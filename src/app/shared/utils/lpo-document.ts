import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { brandAccent, drawFooterOnAllPages, drawLetterhead, loadCompanyBranding, loadCompanyLogo } from './pdf-letterhead';
import { safeFileName } from './payment-reports';

// ============================================================================
// Printable Local Purchase Order — preview (PDF in an iframe), PDF download
// and Excel, all from the same LPO object. Prices are printed only once they
// have been entered (at "Mark as Sent"); before that the LPO is a quantities-
// only order.
// ============================================================================

export const LPO_PRICED_STATUSES = ['sent', 'partial', 'received', 'invoiced', 'paid'];

/** Prices are shown once the LPO has been sent (or, for a cancelled LPO, if it was priced). */
export const lpoHasPrices = (lpo: any): boolean =>
  !!lpo && (LPO_PRICED_STATUSES.includes(lpo.status) || (lpo.status === 'cancelled' && +lpo.total > 0));

const money = (n: any) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate = (d: any) => {
  if (!d) return '—';
  const x = new Date(d);
  return isNaN(+x) ? String(d) : x.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};
const plain = (html: any) =>
  String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
const person = (u: any) => (u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() : '');

export async function buildLpoPdf(lpo: any): Promise<jsPDF> {
  const priced = lpoHasPrices(lpo);
  const cur = lpo.currency || 'TZS';
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const M = 14;
  const [logo, branding] = await Promise.all([loadCompanyLogo(), loadCompanyBranding()]);
  let y = drawLetterhead(doc, {
    title: 'LOCAL PURCHASE ORDER',
    subtitle: `${lpo.lpoNo}  ·  ${fmtDate(lpo.date)}  ·  ${String(lpo.status || '').toUpperCase()}`,
    logoDataUrl: logo,
    branding,
  });
  const accent = brandAccent();

  // Two info boxes: supplier | order
  const boxW = (W - 2 * M - 6) / 2;
  const box = (x: number, title: string, rows: [string, string][]) => {
    const lines = rows.filter(([, v]) => v && v !== '—');
    const h = 10 + lines.length * 5.2;
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(x, y, boxW, h, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(title.toUpperCase(), x + 4, y + 6);
    doc.setFontSize(9);
    lines.forEach(([k, v], i) => {
      const ly = y + 11.5 + i * 5.2;
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
      doc.text(k, x + 4, ly);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(doc.splitTextToSize(String(v), boxW - 34)[0], x + 30, ly);
    });
    return h;
  };
  const s = lpo.supplier || {};
  const h1 = box(M, 'Supplier', [
    ['Name', s.name || '—'],
    ['Address', s.address || '—'],
    ['Phone', s.phone || '—'],
    ['Email', s.email || '—'],
    ['TIN', s.taxNumber || '—'],
  ]);
  const h2 = box(M + boxW + 6, 'Order details', [
    ['Project', lpo.project ? `${lpo.project.projectCode || ''} ${lpo.project.name || ''}`.trim() : '—'],
    ['Activity', lpo.activity?.name || '—'],
    ['Requisition', lpo.requisition?.requisitionNo || '—'],
    ['Delivery date', fmtDate(lpo.deliveryDate)],
    ['Deliver to', lpo.deliveryAddress || '—'],
    ['Payment terms', lpo.paymentTerms || '—'],
  ]);
  y += Math.max(h1, h2) + 7;

  const items = [...(lpo.items || [])].sort((a: any, b: any) => (a.serialNo || 0) - (b.serialNo || 0));
  const head = priced
    ? [['#', 'Description', 'Unit', 'Qty', `Unit price (${cur})`, `Amount (${cur})`]]
    : [['#', 'Description', 'Unit', 'Qty']];
  const body = items.map((it: any, i: number) => {
    const row: any[] = [it.serialNo || i + 1, it.description || '', it.unit || '', Number(it.quantity || 0).toLocaleString()];
    if (priced) row.push(money(it.unitPrice), money(it.amount));
    return row;
  });
  const foot = priced
    ? [
        ['', '', '', '', 'Subtotal', money(lpo.subtotal)],
        ['', '', '', '', `VAT (${+lpo.taxRate || 0}%)`, money(lpo.tax)],
        ['', '', '', '', 'TOTAL', `${cur} ${money(lpo.total)}`],
      ]
    : undefined;

  autoTable(doc, {
    startY: y,
    head,
    body,
    foot,
    showFoot: 'lastPage',
    margin: { left: M, right: M },
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 2.6, lineColor: [226, 232, 240], textColor: [15, 23, 42] },
    headStyles: { fillColor: accent, textColor: 255, fontStyle: 'bold' },
    footStyles: { fillColor: [248, 250, 252], textColor: [15, 23, 42], fontStyle: 'bold', halign: 'right' },
    alternateRowStyles: { fillColor: [250, 251, 253] },
    columnStyles: priced
      ? { 0: { cellWidth: 10, halign: 'center' }, 2: { cellWidth: 18 }, 3: { cellWidth: 18, halign: 'right' }, 4: { cellWidth: 32, halign: 'right' }, 5: { cellWidth: 34, halign: 'right' } }
      : { 0: { cellWidth: 10, halign: 'center' }, 2: { cellWidth: 26 }, 3: { cellWidth: 24, halign: 'right' } },
  });
  y = (doc as any).lastAutoTable.finalY + 8;

  if (!priced) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Prices to be confirmed by the supplier — they are entered when the LPO is sent.', M, y);
    y += 7;
  }

  const notes = plain(lpo.notes);
  if (notes) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('Notes / Terms', M, y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const lines = doc.splitTextToSize(notes, W - 2 * M);
    doc.text(lines, M, y + 5);
    y += 7 + lines.length * 4;
  }

  // Signatures
  if (y > 250) {
    doc.addPage();
    y = 20;
  }
  y = Math.max(y + 6, 238);
  const sigW = (W - 2 * M - 12) / 3;
  [
    ['Prepared by', person(lpo.preparedBy)],
    ['Approved by', person(lpo.approvedBy)],
    ['Supplier acceptance', ''],
  ].forEach(([label, name], i) => {
    const x = M + i * (sigW + 6);
    doc.setDrawColor(148, 163, 184);
    doc.line(x, y + 12, x + sigW, y + 12);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(name || ' ', x, y + 10);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(`${label}  ·  Sign / Date`, x, y + 16.5);
  });

  drawFooterOnAllPages(doc, branding?.name);
  return doc;
}

export async function buildLpoPdfUrl(lpo: any): Promise<string> {
  return URL.createObjectURL((await buildLpoPdf(lpo)).output('blob'));
}

export async function downloadLpoPdf(lpo: any): Promise<void> {
  (await buildLpoPdf(lpo)).save(`${safeFileName(lpo.lpoNo || 'lpo')}.pdf`);
}

export function downloadLpoExcel(lpo: any): void {
  const priced = lpoHasPrices(lpo);
  const cur = lpo.currency || 'TZS';
  const s = lpo.supplier || {};
  const aoa: any[][] = [
    ['LOCAL PURCHASE ORDER'],
    ['LPO No', lpo.lpoNo, '', 'Status', String(lpo.status || '').toUpperCase()],
    ['Date', fmtDate(lpo.date), '', 'Delivery date', fmtDate(lpo.deliveryDate)],
    ['Supplier', s.name || '', '', 'Project', lpo.project ? `${lpo.project.projectCode || ''} ${lpo.project.name || ''}`.trim() : ''],
    ['Supplier phone', s.phone || '', '', 'Activity', lpo.activity?.name || ''],
    ['Supplier TIN', s.taxNumber || '', '', 'Requisition', lpo.requisition?.requisitionNo || ''],
    ['Deliver to', lpo.deliveryAddress || '', '', 'Payment terms', lpo.paymentTerms || ''],
    [],
    priced ? ['#', 'Description', 'Unit', 'Qty', `Unit price (${cur})`, `Amount (${cur})`, 'Received'] : ['#', 'Description', 'Unit', 'Qty', 'Received'],
  ];
  const items = [...(lpo.items || [])].sort((a: any, b: any) => (a.serialNo || 0) - (b.serialNo || 0));
  items.forEach((it: any, i: number) => {
    aoa.push(
      priced
        ? [it.serialNo || i + 1, it.description || '', it.unit || '', +it.quantity || 0, +it.unitPrice || 0, +it.amount || 0, +it.quantityReceived || 0]
        : [it.serialNo || i + 1, it.description || '', it.unit || '', +it.quantity || 0, +it.quantityReceived || 0],
    );
  });
  if (priced) {
    aoa.push([], ['', '', '', '', 'Subtotal', +lpo.subtotal || 0], ['', '', '', '', `VAT (${+lpo.taxRate || 0}%)`, +lpo.tax || 0], ['', '', '', '', 'TOTAL', +lpo.total || 0]);
  } else {
    aoa.push([], ['Prices to be confirmed by the supplier — entered when the LPO is sent.']);
  }
  const notes = plain(lpo.notes);
  if (notes) aoa.push([], ['Notes', notes]);
  aoa.push([], ['Prepared by', person(lpo.preparedBy)], ['Approved by', person(lpo.approvedBy)]);

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [{ wch: 16 }, { wch: 42 }, { wch: 10 }, { wch: 16 }, { wch: 20 }, { wch: 20 }, { wch: 12 }];
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: priced ? 6 : 4 } }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'LPO');
  XLSX.writeFile(wb, `${safeFileName(lpo.lpoNo || 'lpo')}.xlsx`);
}
