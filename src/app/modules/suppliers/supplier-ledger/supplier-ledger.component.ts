import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DocumentViewerService } from '../../../core/services/document-viewer.service';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { SupplierService, ProductService, ProjectService } from '../../../core/services/domain.services';
import { loadCompanyLogo, drawLetterhead, drawFooterOnAllPages } from '../../../shared/utils/pdf-letterhead';
import { SearchableSelectComponent, SelectOption } from '../../../shared/components/searchable-select/searchable-select.component';

type Tab = 'statement' | 'owe' | 'items' | 'invoices';
type Period = 'month' | '3m' | 'year' | 'all' | 'custom';

interface StatementLine {
  date: string;
  kind: 'invoice' | 'payment';
  ref: string;
  detail: string;
  project: string;
  debit: number; // billed to us
  credit: number; // paid by us
  balance: number; // running: what we owe
  invoiceId: string;
}

@Component({
  selector: 'app-supplier-ledger',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, SearchableSelectComponent],
  templateUrl: './supplier-ledger.component.html',
  styleUrls: ['./supplier-ledger.component.css'],
})
export class SupplierLedgerComponent implements OnInit {
  supplierId = '';
  loading = false;

  supplier: any = null;
  items: any[] = [];
  invoices: any[] = [];
  summary: any = null;

  projects: any[] = [];
  products: any[] = [];
  projectOptions: SelectOption[] = [];
  productOptions: SelectOption[] = [];

  projectId = '';
  productId = '';
  startDate = '';
  endDate = '';
  period: Period = 'all';
  showFilters = false;

  tab: Tab = 'statement';
  itemSearch = '';
  itemSort: { key: 'date' | 'amount' | 'qty' | 'product'; dir: 1 | -1 } = { key: 'date', dir: -1 };
  expanded = new Set<string>();

  // derived (rebuilt after each load)
  statement: StatementLine[] = [];
  months: { key: string; label: string; invoiced: number; paid: number }[] = [];
  monthMax = 1;
  topProducts: { name: string; amount: number; qty: number; unit: string }[] = [];
  byProject: { name: string; invoiced: number; paid: number; balance: number }[] = [];
  hoverMonth: string | null = null;

  previewing = false;

  constructor(
    private route: ActivatedRoute,
    private svc: SupplierService,
    private productSvc: ProductService,
    private projectSvc: ProjectService,
    private viewer: DocumentViewerService,
  ) {}

  ngOnInit(): void {
    this.supplierId = this.route.snapshot.paramMap.get('id') || '';
    if (!this.supplierId) return;
    // Coming from a project's Finance ledger, start filtered on that project
    this.projectId = this.route.snapshot.queryParamMap.get('projectId') || '';
    if (this.projectId) this.showFilters = true;

    loadCompanyLogo();
    this.load();
    this.projectSvc.getAll({ limit: 1000 }).subscribe({
      next: (res: any) => {
        this.projects = res.data || [];
        this.projectOptions = this.projects.map((p) => ({
          value: p.id,
          label: p.projectCode && p.name ? `${p.projectCode} — ${p.name}` : p.name || p.projectCode,
        }));
      },
      error: () => {},
    });
    this.productSvc.getAll().subscribe({
      next: (res: any) => {
        this.products = res.data?.products || res.data || [];
        this.productOptions = this.products.map((p: any) => ({ value: p.id, label: p.name, sublabel: p.code || '' }));
      },
      error: () => {},
    });
  }

  // ── Data ────────────────────────────────────────────────────────────────
  load(): void {
    this.loading = true;
    const params: any = {};
    if (this.projectId) params.projectId = this.projectId;
    if (this.productId) params.productId = this.productId;
    if (this.startDate) params.startDate = this.startDate;
    if (this.endDate) params.endDate = this.endDate;

    this.svc.getLedger(this.supplierId, params).subscribe({
      next: (res: any) => {
        this.supplier = res.data?.supplier;
        this.items = res.data?.items || [];
        this.invoices = res.data?.invoices || [];
        this.summary = res.data?.summary;
        this.derive();
        this.loading = false;
      },
      error: () => {
        this.loading = false;
      },
    });
  }

  private derive(): void {
    // Statement — invoices bill us, payments settle; running balance = what we owe
    const lines: Omit<StatementLine, 'balance'>[] = [];
    for (const inv of this.invoices) {
      lines.push({
        date: inv.date, kind: 'invoice', ref: inv.invoiceNo, detail: inv.description || 'Invoice',
        project: inv.project?.name || '—', debit: +inv.amount || 0, credit: 0, invoiceId: inv.id,
      });
      for (const p of inv.paymentHistory || []) {
        lines.push({
          date: p.date, kind: 'payment', ref: p.reference || inv.invoiceNo,
          detail: `${p.method || 'Payment'} — invoice ${inv.invoiceNo}${p.notes ? ' · ' + p.notes : ''}`,
          project: inv.project?.name || '—', debit: 0, credit: +p.amount || 0, invoiceId: inv.id,
        });
      }
    }
    lines.sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.kind === 'invoice' ? -1 : 1));
    let bal = 0;
    this.statement = lines.map((l) => ({ ...l, balance: (bal = Math.round((bal + l.debit - l.credit) * 100) / 100) }));

    // Monthly invoiced vs paid (last 12 months that have data, ending at the newest)
    const map = new Map<string, { invoiced: number; paid: number }>();
    const bump = (d: string, k: 'invoiced' | 'paid', v: number) => {
      if (!d) return;
      const key = d.slice(0, 7);
      const m = map.get(key) || { invoiced: 0, paid: 0 };
      m[k] += v;
      map.set(key, m);
    };
    for (const l of lines) bump(l.date, l.kind === 'invoice' ? 'invoiced' : 'paid', l.debit || l.credit);
    const keys = [...map.keys()].sort();
    const end = keys.length ? keys[keys.length - 1] : new Date().toISOString().slice(0, 7);
    const months: { key: string; label: string; invoiced: number; paid: number }[] = [];
    const [ey, em] = end.split('-').map(Number);
    for (let i = 11; i >= 0; i--) {
      const d = new Date(ey, em - 1 - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const v = map.get(key) || { invoiced: 0, paid: 0 };
      months.push({ key, label: d.toLocaleDateString('en-GB', { month: 'short' }), ...v });
    }
    this.months = months;
    this.monthMax = Math.max(1, ...months.map((m) => Math.max(m.invoiced, m.paid)));

    // Top products (priced supply only)
    const prod = new Map<string, { name: string; amount: number; qty: number; unit: string }>();
    for (const i of this.items.filter((x) => x.priced !== false)) {
      const name = i.product?.name || i.description || 'Item';
      const p = prod.get(name) || { name, amount: 0, qty: 0, unit: i.unit || '' };
      p.amount += +i.amount || 0;
      p.qty += +i.quantity || 0;
      prod.set(name, p);
    }
    this.topProducts = [...prod.values()].sort((a, b) => b.amount - a.amount).slice(0, 6);

    // By project (invoices)
    const proj = new Map<string, { name: string; invoiced: number; paid: number; balance: number }>();
    for (const inv of this.invoices) {
      const name = inv.project?.name || 'General';
      const p = proj.get(name) || { name, invoiced: 0, paid: 0, balance: 0 };
      p.invoiced += +inv.amount || 0;
      p.paid += +inv.paid || 0;
      p.balance += +inv.balance || 0;
      proj.set(name, p);
    }
    this.byProject = [...proj.values()].sort((a, b) => b.invoiced - a.invoiced);
  }

  // ── Filters ─────────────────────────────────────────────────────────────
  setPeriod(p: Period): void {
    this.period = p;
    const today = new Date();
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    if (p === 'all') {
      this.startDate = '';
      this.endDate = '';
    } else if (p === 'month') {
      this.startDate = iso(new Date(today.getFullYear(), today.getMonth(), 1));
      this.endDate = iso(today);
    } else if (p === '3m') {
      this.startDate = iso(new Date(today.getFullYear(), today.getMonth() - 2, 1));
      this.endDate = iso(today);
    } else if (p === 'year') {
      this.startDate = `${today.getFullYear()}-01-01`;
      this.endDate = iso(today);
    }
    if (p !== 'custom') this.load();
    else this.showFilters = true;
  }

  onProjectFilterChange(val: any): void {
    this.projectId = val || '';
    this.load();
  }

  onProductFilterChange(val: any): void {
    this.productId = val || '';
    this.load();
  }

  onDateChange(): void {
    this.period = 'custom';
    this.load();
  }

  applyFilters(): void {
    this.load();
  }

  clearFilters(): void {
    this.projectId = '';
    this.productId = '';
    this.startDate = '';
    this.endDate = '';
    this.period = 'all';
    this.load();
  }

  get activeFilterCount(): number {
    return [this.projectId, this.productId, this.startDate || this.endDate].filter(Boolean).length;
  }

  get filterLabel(): string {
    const parts: string[] = [];
    if (this.projectId) parts.push(this.projectOptions.find((o) => o.value === this.projectId)?.label || 'Project');
    if (this.productId) parts.push(this.productOptions.find((o) => o.value === this.productId)?.label || 'Product');
    if (this.startDate || this.endDate) parts.push(`${this.fmtDate(this.startDate) || '…'} → ${this.endDate ? this.fmtDate(this.endDate) : 'today'}`);
    return parts.join(' · ');
  }

  // ── Views ───────────────────────────────────────────────────────────────
  get statementDesc(): StatementLine[] {
    return [...this.statement].reverse();
  }

  get filteredItems(): any[] {
    const q = this.itemSearch.trim().toLowerCase();
    const list = this.items.filter(
      (i) => !q || [i.product?.name, i.description, i.lpoNo, i.project?.name].some((v) => (v || '').toLowerCase().includes(q)),
    );
    const { key, dir } = this.itemSort;
    const val = (i: any) =>
      key === 'date' ? i.date || '' : key === 'amount' ? +i.amount || 0 : key === 'qty' ? +i.quantity || 0 : (i.product?.name || i.description || '').toLowerCase();
    return list.sort((a, b) => (val(a) > val(b) ? 1 : val(a) < val(b) ? -1 : 0) * dir);
  }

  get filteredItemsTotal(): number {
    return this.filteredItems.filter((i) => i.priced !== false).reduce((s, i) => s + (+i.amount || 0), 0);
  }

  sortItems(key: 'date' | 'amount' | 'qty' | 'product'): void {
    this.itemSort = this.itemSort.key === key ? { key, dir: this.itemSort.dir === 1 ? -1 : 1 } : { key, dir: key === 'product' ? 1 : -1 };
  }

  toggle(id: string): void {
    this.expanded.has(id) ? this.expanded.delete(id) : this.expanded.add(id);
  }

  openInvoice(id: string): void {
    this.tab = 'invoices';
    this.expanded.add(id);
    setTimeout(() => document.getElementById('inv-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
  }

  // "Balance owed" = what WE still owe THIS supplier (invoices minus payments)
  getOutstandingInvoices(): any[] {
    return this.invoices
      .filter((inv) => (inv.balance || 0) > 0.009)
      .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
  }

  // Delivered items an invoice covers — matched by the LPO it was raised against
  getItemsForInvoice(inv: any): any[] {
    if (!inv?.lpoId) return [];
    return this.items.filter((i) => i.lpoId === inv.lpoId);
  }

  dueInfo(inv: any): { label: string; cls: string } {
    if (!inv.dueDate) return { label: 'No due date', cls: 'none' };
    const days = Math.round((new Date(inv.dueDate).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000);
    if (days < 0) return { label: `${-days} day${days === -1 ? '' : 's'} overdue`, cls: 'late' };
    if (days === 0) return { label: 'Due today', cls: 'soon' };
    if (days <= 7) return { label: `Due in ${days} day${days === 1 ? '' : 's'}`, cls: 'soon' };
    return { label: `Due ${this.fmtDate(inv.dueDate)}`, cls: 'ok' };
  }

  invPaidPct(inv: any): number {
    return +inv.amount > 0 ? Math.min(100, Math.round(((+inv.paid || 0) / +inv.amount) * 100)) : 0;
  }

  get paidPct(): number {
    const inv = +this.summary?.totalInvoiced || 0;
    return inv > 0 ? Math.min(100, Math.round(((+this.summary?.totalPaid || 0) / inv) * 100)) : 0;
  }

  get outstandingTotal(): number {
    return this.getOutstandingInvoices().reduce((s, i) => s + (+i.balance || 0), 0);
  }

  barH(v: number): number {
    return Math.round((v / this.monthMax) * 100);
  }

  pctOf(v: number, max: number): number {
    return max > 0 ? Math.max(2, Math.round((v / max) * 100)) : 0;
  }

  plain(html: any): string {
    return String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  }

  getInitials(name: string): string {
    return name?.split(' ').filter(Boolean).map((w) => w[0]).join('').toUpperCase().slice(0, 2) || '?';
  }

  telHref(p: string): string {
    return 'tel:' + String(p || '').replace(/[^\d+]/g, '');
  }

  fmtDate(d: string): string {
    if (!d) return '';
    return new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  formatCurrency(v: any): string {
    return (Number(v) || 0).toLocaleString('en-US', { maximumFractionDigits: 0 });
  }

  compact(n: any): string {
    const v = Number(n) || 0;
    const a = Math.abs(v);
    if (a >= 1e9) return (v / 1e9).toFixed(1).replace(/\.0$/, '') + 'B';
    if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
    if (a >= 1e3) return (v / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'K';
    return v.toLocaleString();
  }

  statusCls(status: string): string {
    const s = (status || '').toLowerCase();
    if (s === 'paid') return 'paid';
    if (s.includes('partial')) return 'partial';
    if (s === 'overdue') return 'late';
    if (s.includes('pending')) return 'pending';
    return 'open';
  }

  lpoStatusCls(status: string): string {
    return ['received', 'invoiced', 'paid'].includes(status) ? 'paid' : ['sent', 'partial'].includes(status) ? 'partial' : status === 'cancelled' ? 'late' : 'open';
  }

  // ── PDF preview ─────────────────────────────────────────────────────────
  async previewPdf(): Promise<void> {
    this.previewing = true;
    try {
      await this.downloadPdf(true);
    } finally {
      this.previewing = false;
    }
  }

  private fileBase(): string {
    return `supplier-ledger-${this.supplier?.name || this.supplierId}-${new Date().toISOString().slice(0, 10)}`;
  }

  // ── Excel ───────────────────────────────────────────────────────────────
  exportExcel(): void {
    const wb = XLSX.utils.book_new();
    const summarySheet = XLSX.utils.aoa_to_sheet([
      ['Supplier Ledger', this.supplier?.name || ''],
      ['Period / filters', this.filterLabel || 'All'],
      ['Generated', new Date().toLocaleString()],
      [],
      ['Total Supplied (TZS)', this.summary?.totalSupplied ?? 0],
      ['Total Invoiced (TZS)', this.summary?.totalInvoiced ?? 0],
      ['Total Paid (TZS)', this.summary?.totalPaid ?? 0],
      ['Balance Owed (TZS)', this.summary?.balance ?? 0],
    ]);
    XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary');

    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        this.statement.map((l) => ({
          Date: this.fmtDate(l.date), Type: l.kind === 'invoice' ? 'Invoice' : 'Payment', Reference: l.ref, Details: l.detail,
          Project: l.project, 'Billed (TZS)': l.debit || '', 'Paid (TZS)': l.credit || '', 'Balance (TZS)': l.balance,
        })),
      ),
      'Statement',
    );

    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        this.items.map((i) => ({
          Date: this.fmtDate(i.date), 'LPO No': i.lpoNo, Project: i.project?.name || '—', Product: i.product?.name || i.description,
          Description: i.description, Unit: i.unit || '', Quantity: i.quantity, 'Qty Received': i.quantityReceived,
          'Unit Price': i.priced === false ? '' : i.unitPrice, Amount: i.priced === false ? '' : i.amount, Status: i.status,
        })),
      ),
      'Items Supplied',
    );

    const paymentRows: any[] = [];
    for (const inv of this.invoices) {
      if (!inv.paymentHistory?.length) {
        paymentRows.push({ 'Invoice No': inv.invoiceNo, Date: this.fmtDate(inv.date), Project: inv.project?.name || '—', 'Invoice Amount': inv.amount, 'Payment Date': '', 'Payment Amount': '', Method: '', Reference: '', Notes: '(no payments recorded yet)' });
      } else {
        for (const p of inv.paymentHistory) {
          paymentRows.push({ 'Invoice No': inv.invoiceNo, Date: this.fmtDate(inv.date), Project: inv.project?.name || '—', 'Invoice Amount': inv.amount, 'Payment Date': this.fmtDate(p.date), 'Payment Amount': p.amount, Method: p.method || '', Reference: p.reference || '', Notes: p.notes || '' });
        }
      }
    }
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(paymentRows), 'Payments');
    XLSX.writeFile(wb, `${this.fileBase()}.xlsx`);
  }

  // ── PDF ─────────────────────────────────────────────────────────────────
  async downloadPdf(preview = false): Promise<void> {
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const marginX = 14;
    const contentWidth = pageWidth - marginX * 2;
    const C = {
      green: [22, 163, 74] as [number, number, number],
      blue: [37, 99, 235] as [number, number, number],
      indigo: [67, 56, 202] as [number, number, number],
      gray: [107, 114, 128] as [number, number, number],
      dark: [17, 24, 39] as [number, number, number],
      lightBg: [248, 250, 252] as [number, number, number],
      red: [220, 38, 38] as [number, number, number],
    };

    const logo = await loadCompanyLogo();
    let y = drawLetterhead(doc, {
      title: 'SUPPLIER LEDGER',
      subtitle: `${this.supplier?.name || ''}${this.supplier?.phone ? '  —  ' + this.supplier.phone : ''}${this.filterLabel ? '  ·  ' + this.filterLabel : ''}`,
      logoDataUrl: logo,
    });

    const cardGap = 4;
    const cardWidth = (contentWidth - cardGap * 3) / 4;
    [
      { label: 'TOTAL SUPPLIED', value: this.summary?.totalSupplied || 0, color: C.blue },
      { label: 'TOTAL INVOICED', value: this.summary?.totalInvoiced || 0, color: C.gray },
      { label: 'TOTAL PAID', value: this.summary?.totalPaid || 0, color: C.green },
      { label: 'BALANCE OWED', value: this.summary?.balance || 0, color: (this.summary?.balance || 0) > 0 ? C.red : C.green },
    ].forEach((c, i) => {
      const x = marginX + i * (cardWidth + cardGap);
      doc.setFillColor(...C.lightBg);
      doc.roundedRect(x, y, cardWidth, 22, 2, 2, 'F');
      doc.setFillColor(...c.color);
      doc.roundedRect(x, y, 1.5, 22, 0, 0, 'F');
      doc.setFontSize(7);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...C.gray);
      doc.text(c.label, x + 5, y + 8);
      doc.setFontSize(12);
      doc.setTextColor(...C.dark);
      doc.text(this.formatCurrency(c.value), x + 5, y + 17);
    });
    y += 30;

    const tableDefaults = {
      margin: { left: marginX, right: marginX },
      styles: { fontSize: 7.5, cellPadding: 2.5, textColor: C.dark },
      alternateRowStyles: { fillColor: [249, 250, 251] as [number, number, number] },
      headStyles: { fontSize: 7, fontStyle: 'bold' as const, textColor: 255 },
      footStyles: { fontStyle: 'bold' as const, fillColor: [241, 245, 249] as [number, number, number], textColor: C.dark },
    };
    const heading = (t: string) => {
      if (y > 240) { doc.addPage(); y = 20; }
      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...C.dark);
      doc.text(t, marginX, y);
      y += 6;
    };

    heading('Statement of account');
    autoTable(doc, {
      ...tableDefaults,
      startY: y,
      head: [['Date', 'Type', 'Reference', 'Details', 'Billed', 'Paid', 'Balance']],
      body: this.statement.map((l) => [
        this.fmtDate(l.date), l.kind === 'invoice' ? 'Invoice' : 'Payment', l.ref, l.detail,
        l.debit ? this.formatCurrency(l.debit) : '', l.credit ? this.formatCurrency(l.credit) : '', this.formatCurrency(l.balance),
      ]),
      headStyles: { ...tableDefaults.headStyles, fillColor: C.indigo },
      foot: [['', '', '', 'Closing balance', this.formatCurrency(this.summary?.totalInvoiced || 0), this.formatCurrency(this.summary?.totalPaid || 0), this.formatCurrency(this.summary?.balance || 0)]],
      columnStyles: { 3: { cellWidth: 58 }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' } },
    });
    y = (doc as any).lastAutoTable.finalY + 10;

    heading('Items supplied');
    autoTable(doc, {
      ...tableDefaults,
      startY: y,
      head: [['Date', 'LPO No', 'Project', 'Product', 'Qty', 'Unit Price', 'Amount']],
      body: this.items.map((i) => [
        this.fmtDate(i.date), i.lpoNo, i.project?.name || '—', i.product?.name || i.description, `${i.quantity} ${i.unit || ''}`,
        i.priced === false ? 'at sending' : this.formatCurrency(i.unitPrice), i.priced === false ? '—' : this.formatCurrency(i.amount),
      ]),
      headStyles: { ...tableDefaults.headStyles, fillColor: C.blue },
      foot: [['', '', '', '', '', 'Total', this.formatCurrency(this.summary?.totalSupplied || 0)]],
      columnStyles: { 5: { halign: 'right' }, 6: { halign: 'right' } },
    });
    y = (doc as any).lastAutoTable.finalY + 10;

    heading('Invoices & payments');
    autoTable(doc, {
      ...tableDefaults,
      startY: y,
      head: [['Invoice No', 'Date', 'Due', 'Project', 'Status', 'Amount', 'Paid', 'Balance']],
      body: this.invoices.map((inv) => [
        inv.invoiceNo, this.fmtDate(inv.date), this.fmtDate(inv.dueDate) || '—', inv.project?.name || '—', inv.status,
        this.formatCurrency(inv.amount), this.formatCurrency(inv.paid), this.formatCurrency(inv.balance),
      ]),
      headStyles: { ...tableDefaults.headStyles, fillColor: C.green },
      foot: [['', '', '', '', 'Total', this.formatCurrency(this.summary?.totalInvoiced || 0), this.formatCurrency(this.summary?.totalPaid || 0), this.formatCurrency(this.summary?.balance || 0)]],
      columnStyles: { 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' } },
    });

    drawFooterOnAllPages(doc);
    if (preview) {
      this.viewer.openBlob(doc.output('blob'), `${this.fileBase()}.pdf`, `Supplier Ledger — ${this.supplier?.name || ''}`);
      return;
    }
    doc.save(`${this.fileBase()}.pdf`);
  }
}
