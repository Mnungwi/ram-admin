import { Component, Input, ViewChild, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { firstValueFrom, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import Swal from 'sweetalert2';
import { AuthService } from '../../../../../core/services/auth.service';
import { FinanceService, ProjectService } from '../../../../../core/services/domain.services';
import { ReportPreviewComponent } from '../../../../../shared/components/report-preview/report-preview.component';
import { AttachmentsModalComponent } from '../../../../../shared/components/attachments/attachments-modal.component';
import { AttachmentEntity, AttachmentService } from '../../../../../core/services/attachment.service';
import { REPORT_COLORS, ReportCard, ReportDef, ReportSection, fmtDate, safeFileName } from '../../../../../shared/utils/payment-reports';
import {
  byCategorySection,
  bySupplierSection,
  byTechnicianSection,
  expensesSection,
  invoicePaymentHistorySection,
  invoicesSection,
  technicianPaymentsSection,
  otherPaymentsSection,
  byOtherCategorySection,
  totals,
} from '../../../../../shared/utils/payment-report-builders';
import { PaymentsTabComponent } from '../payments-tab/payments-tab.component';
import { InvoicesTabComponent } from '../invoices-tab/invoices-tab.component';
import { ExpensesTabComponent } from '../expenses-tab/expenses-tab.component';
import { OtherPaymentsTabComponent } from '../other-payments-tab/other-payments-tab.component';
import { InvoicePaymentHistoryComponent } from './invoice-payment-history.component';

export type LedgerType = 'labour' | 'invoice' | 'expense' | 'other';

export interface LedgerRow {
  type: LedgerType;
  id: string;
  date: string;
  reference: string;
  description: string;
  payee: string;
  activity: string;
  amount: number;
  paid: number;
  balance: number;
  status: string;
  biometricVerified?: boolean;
  source: any;
}

/**
 * Ledger moja ya Payments + Invoices + Expenses.
 * Data na modal (fingerprint, approve, malipo ya awamu, category) zinabaki kwenye
 * tab components zilizopo — hapa zinatumika katika hali ya `embedded`.
 */
@Component({
  selector: 'app-ledger-tab',
  standalone: true,
  imports: [CommonModule, FormsModule, PaymentsTabComponent, InvoicesTabComponent, ExpensesTabComponent, OtherPaymentsTabComponent, ReportPreviewComponent, AttachmentsModalComponent, InvoicePaymentHistoryComponent],
  templateUrl: './ledger-tab.component.html',
  styleUrls: ['./ledger-tab.component.css'],
})
export class LedgerTabComponent {
  @Input() projectId!: string;

  @ViewChild(PaymentsTabComponent) paymentsCmp?: PaymentsTabComponent;
  @ViewChild(InvoicesTabComponent) invoicesCmp?: InvoicesTabComponent;
  @ViewChild(ExpensesTabComponent) expensesCmp?: ExpensesTabComponent;
  @ViewChild(OtherPaymentsTabComponent) otherCmp?: OtherPaymentsTabComponent;

  readonly typeMeta: Record<LedgerType, { label: string; icon: string; color: string }> = {
    labour: { label: 'Technician Payment', icon: 'fa-helmet-safety', color: '#3b82f6' },
    invoice: { label: 'Supplier Invoice', icon: 'fa-file-invoice', color: '#a855f7' },
    expense: { label: 'Expense', icon: 'fa-receipt', color: '#f59e0b' },
    other: { label: 'Other Payment', icon: 'fa-money-check-dollar', color: '#0d9488' },
  };
  readonly types: LedgerType[] = ['labour', 'invoice', 'expense', 'other'];

  private data: Record<LedgerType, LedgerRow[]> = { labour: [], invoice: [], expense: [], other: [] };
  private loaded: Record<LedgerType, boolean> = { labour: false, invoice: false, expense: false, other: false };

  rows: LedgerRow[] = [];
  filtered: LedgerRow[] = [];

  typeFilter: LedgerType | '' = '';
  statusFilter = '';
  search = '';
  startDate = '';
  endDate = '';

  showNewMenu = false;

  // Ripoti (preview + download PDF/Excel)
  showReportMenu = false;
  report: ReportDef | null = null;
  buildingReport = false;
  projectName = '';
  showInvoicePayments = false;

  async openInvoicePaymentHistory(): Promise<void> {
    this.showReportMenu = false;
    await this.ensureProjectName();
    this.showInvoicePayments = true;
  }

  constructor(
    public auth: AuthService,
    private router: Router,
    private financeSvc: FinanceService,
    private projectSvc: ProjectService,
    private attachmentSvc: AttachmentService,
  ) {}

  // ── Attachments (📎 kwa kila mstari) ───────────────────────
  readonly attType: Record<LedgerType, AttachmentEntity> = { labour: 'payment', invoice: 'invoice', expense: 'expense', other: 'other_payment' };
  private readonly attHint: Record<LedgerType, string> = {
    labour: 'Payment voucher, measurement sheet, signed acknowledgement',
    invoice: "Supplier's invoice copy, delivery note, GRN",
    expense: 'Receipt / EFD receipt, supporting documents',
    other: 'Receipt, official invoice / demand note, bank slip',
  };
  attCounts: Record<string, number> = {};
  att: { type: AttachmentEntity; id: string; heading: string; hint: string; canEdit: boolean } | null = null;

  private loadAttCounts(t: LedgerType): void {
    const ids = this.data[t].map((r) => r.id);
    this.attachmentSvc.counts(this.attType[t], this.projectId, ids).subscribe((c) => (this.attCounts = { ...this.attCounts, ...c }));
  }

  openAttachments(r: LedgerRow): void {
    this.att = {
      type: this.attType[r.type],
      id: r.id,
      heading: `${this.typeMeta[r.type].label}: ${r.description}${r.payee && r.payee !== '—' ? ' — ' + r.payee : ''}`,
      hint: this.attHint[r.type],
      canEdit: this.canCreate(r.type),
    };
  }

  onAttCount(n: number): void {
    if (this.att) this.attCounts = { ...this.attCounts, [this.att.id]: n };
  }

  get loading(): boolean {
    return !(this.loaded.labour && this.loaded.invoice && this.loaded.expense && this.loaded.other);
  }

  // ── Kupokea data kutoka kwa tab components ─────────────────
  onPayments(list: any[]): void {
    this.data.labour = list.map((p) => {
      const amount = +p.amount || 0;
      const paid = p.status === 'Paid' ? amount : 0;
      return {
        type: 'labour' as LedgerType,
        id: p.id,
        date: p.date,
        reference: p.jobRate ? `${(+p.quantity).toLocaleString()} ${p.unit} × ${(+p.unitRate).toLocaleString()}` : '—',
        description: p.description,
        payee: p.paidTo?.name || '—',
        activity: p.activity?.name || '—',
        amount,
        paid,
        balance: amount - paid,
        status: p.status || 'Open',
        biometricVerified: p.biometricVerified,
        source: p,
      };
    });
    this.loaded.labour = true;
    this.rebuild();
    this.loadAttCounts('labour');
  }

  onInvoices(list: any[]): void {
    this.data.invoice = list.map((inv) => {
      const amount = +inv.amount || 0;
      const paid = +inv.paidAmount || 0;
      return {
        type: 'invoice' as LedgerType,
        id: inv.id,
        date: inv.date,
        reference: inv.invoiceNo + (inv.lpo?.lpoNo ? ` · ${inv.lpo.lpoNo}` : ''),
        description: inv.description,
        payee: inv.supplier?.name || '—',
        activity: inv.activity?.name || '—',
        amount,
        paid,
        balance: inv.balance != null ? +inv.balance : amount - paid,
        status: inv.status || 'Open',
        source: inv,
      };
    });
    this.loaded.invoice = true;
    this.rebuild();
    this.loadAttCounts('invoice');
  }

  onExpenses(list: any[]): void {
    this.data.expense = list.map((e) => {
      const amount = +e.amount || 0;
      return {
        type: 'expense' as LedgerType,
        id: e.id,
        date: e.date,
        reference: e.category?.name || '—',
        description: e.description,
        payee: '—',
        activity: e.activity?.name || '—',
        amount,
        paid: amount,
        balance: 0,
        status: 'Recorded',
        source: e,
      };
    });
    this.loaded.expense = true;
    this.rebuild();
    this.loadAttCounts('expense');
  }

  onOthers(list: any[]): void {
    this.data.other = list.map((o) => {
      const amount = +o.amount || 0;
      return {
        type: 'other' as LedgerType,
        id: o.id,
        date: o.date,
        reference: `${o.voucherNo} · ${o.category}`,
        description: o.description,
        payee: o.payee || '—',
        activity: o.activity?.name || '—',
        amount,
        paid: amount,
        balance: 0,
        status: 'Paid',
        source: o,
      };
    });
    this.loaded.other = true;
    this.rebuild();
    this.loadAttCounts('other');
  }

  private rebuild(): void {
    this.rows = [...this.data.labour, ...this.data.invoice, ...this.data.expense, ...this.data.other].sort((a, b) =>
      (b.date || '').localeCompare(a.date || ''),
    );
    this.applyFilters();
  }

  // ── Filters ───────────────────────────────────────────────
  get statusOptions(): string[] {
    const base = this.typeFilter ? this.rows.filter((r) => r.type === this.typeFilter) : this.rows;
    return Array.from(new Set(base.map((r) => r.status))).sort();
  }

  setType(t: LedgerType | ''): void {
    this.typeFilter = this.typeFilter === t ? '' : t;
    this.statusFilter = '';
    this.applyFilters();
  }

  applyFilters(): void {
    this.filtered = this.rows.filter((r) => this.matches(r, false));
  }

  /** Filters za sasa; `ignoreType` = tumia filters nyingine zote isipokuwa aina (kwa ripoti). */
  private matches(r: LedgerRow, ignoreType: boolean): boolean {
    const term = this.search.trim().toLowerCase();
    {
      if (!ignoreType && this.typeFilter && r.type !== this.typeFilter) return false;
      if (this.statusFilter && r.status !== this.statusFilter) return false;
      const d = (r.date || '').slice(0, 10);
      if (this.startDate && d < this.startDate) return false;
      if (this.endDate && d > this.endDate) return false;
      if (term) {
        const hay = `${r.description} ${r.reference} ${r.payee} ${r.activity}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    }
  }

  clearFilters(): void {
    this.typeFilter = '';
    this.statusFilter = '';
    this.search = '';
    this.startDate = '';
    this.endDate = '';
    this.applyFilters();
  }

  // ── Totals ────────────────────────────────────────────────
  sum(list: LedgerRow[], key: 'amount' | 'paid' | 'balance'): number {
    return list.reduce((s, r) => s + (r[key] || 0), 0);
  }

  typeTotal(t: LedgerType): number {
    return this.sum(this.data[t], 'amount');
  }

  typeCount(t: LedgerType): number {
    return this.data[t].length;
  }

  get grandTotal(): number { return this.sum(this.rows, 'amount'); }
  get grandPaid(): number { return this.sum(this.rows, 'paid'); }
  get grandBalance(): number { return this.sum(this.rows, 'balance'); }

  fmt(n: number): string {
    return (+n || 0).toLocaleString();
  }

  getStatusClass(status: string): string {
    const map: Record<string, string> = {
      Paid: 'status-completed',
      Approved: 'status-completed',
      Recorded: 'status-completed',
      'Partially Paid': 'status-pending',
      'Pending Approval': 'status-pending',
      Open: 'status-pending',
      Overdue: 'status-overdue',
    };
    return map[status] || 'status-pending';
  }

  // ── New ──────────────────────────────────────────────────
  canCreate(t: LedgerType): boolean {
    const perm = { labour: 'payment:create', invoice: 'invoice:create', expense: 'expense:create', other: 'payment:create' }[t];
    return this.auth.hasPermission(perm);
  }

  get canCreateAny(): boolean {
    return this.types.some((t) => this.canCreate(t));
  }

  toggleNewMenu(ev: Event): void {
    ev.stopPropagation();
    this.showNewMenu = !this.showNewMenu;
  }

  @HostListener('document:click')
  closeNewMenu(): void {
    this.showNewMenu = false;
    this.showReportMenu = false;
  }

  // ══════════════════════════════════════════════════════════
  // RIPOTI: preview + download (PDF / Excel)
  // ══════════════════════════════════════════════════════════

  toggleReportMenu(ev: Event): void {
    ev.stopPropagation();
    this.showNewMenu = false;
    this.showReportMenu = !this.showReportMenu;
  }

  get hasActiveFilters(): boolean {
    return !!(this.statusFilter || this.search || this.startDate || this.endDate);
  }

  private filtersMeta(): string[] {
    const parts: string[] = [];
    if (this.startDate || this.endDate) {
      parts.push(`Period: ${this.startDate ? fmtDate(this.startDate) : 'start'} – ${this.endDate ? fmtDate(this.endDate) : 'today'}`);
    } else {
      parts.push('Period: all dates');
    }
    if (this.statusFilter) parts.push(`Status: ${this.statusFilter}`);
    if (this.search.trim()) parts.push(`Search: "${this.search.trim()}"`);
    return [parts.join('   ·   ')];
  }

  private sourcesOf(t: LedgerType): any[] {
    return this.rows.filter((r) => r.type === t && this.matches(r, true)).map((r) => r.source);
  }

  private async ensureProjectName(): Promise<string> {
    if (this.projectName) return this.projectName;
    try {
      const res: any = await firstValueFrom(this.projectSvc.getOne(this.projectId));
      const p = res?.data?.project || res?.data;
      this.projectName = p ? `${p.projectCode ? p.projectCode + ' — ' : ''}${p.name}` : '';
    } catch {
      this.projectName = '';
    }
    return this.projectName;
  }

  /** Historia ya malipo ya invoices (InvoicePayment) — call moja kwa project nzima */
  private async loadInvoicePayments(invoices: any[]): Promise<{ invoice: any; payment: any }[]> {
    if (!invoices.some((i) => +i.paidAmount > 0)) return [];
    const byId = new Map(invoices.map((i) => [i.id, i]));
    const res: any = await firstValueFrom(
      this.financeSvc.getAllInvoicePayments(this.projectId).pipe(catchError(() => of(null))),
    );
    return (res?.data?.payments || [])
      .filter((p: any) => byId.has(p.invoiceId))
      .map((payment: any) => ({ invoice: byId.get(payment.invoiceId), payment }));
  }

  async openReport(kind: 'all' | LedgerType): Promise<void> {
    this.showReportMenu = false;
    this.buildingReport = true;
    try {
      const project = await this.ensureProjectName();
      const techs = kind === 'all' || kind === 'labour' ? this.sourcesOf('labour') : [];
      const invoices = kind === 'all' || kind === 'invoice' ? this.sourcesOf('invoice') : [];
      const expenses = kind === 'all' || kind === 'expense' ? this.sourcesOf('expense') : [];
      const others = kind === 'all' || kind === 'other' ? this.sourcesOf('other') : [];
      const oth = totals.other(others);

      const sections: ReportSection[] = [];
      const cards: ReportCard[] = [];
      const t = totals.technician(techs);
      const inv = totals.invoices(invoices);
      const exp = totals.expenses(expenses);

      if (kind === 'all') {
        cards.push(
          { label: 'Total spending', value: t.total + inv.total + exp + oth, color: REPORT_COLORS.dark },
          { label: 'Technicians', value: t.total, color: REPORT_COLORS.blue },
          { label: 'Supplier invoices', value: inv.total, color: REPORT_COLORS.purple },
          { label: 'Expenses', value: exp, color: REPORT_COLORS.amber },
          { label: 'Other payments', value: oth, color: [13, 148, 136] },
          { label: 'Outstanding', value: t.total - t.paid + inv.balance, color: REPORT_COLORS.red },
        );
      }
      if (kind === 'all' || kind === 'labour') {
        if (kind === 'labour') {
          cards.push(
            { label: 'Payments', value: techs.length, kind: 'count', color: REPORT_COLORS.gray },
            { label: 'Total', value: t.total, color: REPORT_COLORS.blue },
            { label: 'Paid', value: t.paid, color: REPORT_COLORS.green },
            { label: 'Outstanding', value: t.total - t.paid, color: REPORT_COLORS.red },
          );
        }
        sections.push(byTechnicianSection(techs), technicianPaymentsSection(techs));
      }
      if (kind === 'all' || kind === 'invoice') {
        if (kind === 'invoice') {
          cards.push(
            { label: 'Invoices', value: invoices.length, kind: 'count', color: REPORT_COLORS.gray },
            { label: 'Invoiced', value: inv.total, color: REPORT_COLORS.purple },
            { label: 'Paid', value: inv.paid, color: REPORT_COLORS.green },
            { label: 'Balance owed', value: inv.balance, color: REPORT_COLORS.red },
          );
        }
        const history = await this.loadInvoicePayments(invoices);
        sections.push(bySupplierSection(invoices), invoicesSection(invoices), invoicePaymentHistorySection(history));
      }
      if (kind === 'all' || kind === 'expense') {
        if (kind === 'expense') {
          cards.push(
            { label: 'Entries', value: expenses.length, kind: 'count', color: REPORT_COLORS.gray },
            { label: 'Total expenses', value: exp, color: REPORT_COLORS.amber },
          );
        }
        sections.push(byCategorySection(expenses), expensesSection(expenses));
      }
      if (kind === 'all' || kind === 'other') {
        if (kind === 'other') {
          cards.push(
            { label: 'Payments', value: others.length, kind: 'count', color: REPORT_COLORS.gray },
            { label: 'Total paid', value: oth, color: [13, 148, 136] },
          );
        }
        sections.push(byOtherCategorySection(others), otherPaymentsSection(others));
      }

      const titles = {
        all: 'Payments & Expenses Statement',
        other: 'Other Payments History',
        labour: 'Technician Payment History',
        invoice: 'Supplier Invoices & Payment History',
        expense: 'Expenses History',
      };
      this.report = {
        title: titles[kind],
        subtitle: project || 'Project',
        meta: this.filtersMeta(),
        cards,
        sections,
        orientation: 'landscape',
        fileName: `${safeFileName(titles[kind])}-${safeFileName(project || this.projectId)}-${new Date().toISOString().slice(0, 10)}`,
      };
    } catch (e: any) {
      Swal.fire('Error', e?.message || 'Failed to prepare the report.', 'error');
    } finally {
      this.buildingReport = false;
    }
  }

  createNew(t: LedgerType): void {
    this.showNewMenu = false;
    if (t === 'labour') this.paymentsCmp?.openAddModal();
    if (t === 'invoice') this.invoicesCmp?.openAddModal();
    if (t === 'expense') this.expensesCmp?.openAddModal();
    if (t === 'other') this.otherCmp?.openAddModal();
  }

  // ── Row actions (zinapelekwa kwa component husika) ────────
  edit(r: LedgerRow): void {
    if (r.type === 'labour') this.paymentsCmp?.openEditModal(r.source);
    if (r.type === 'invoice') this.invoicesCmp?.openEditModal(r.source);
    if (r.type === 'expense') this.expensesCmp?.openEditModal(r.source);
    if (r.type === 'other') this.otherCmp?.openEditModal(r.source);
  }

  remove(r: LedgerRow): void {
    if (r.type === 'labour') this.paymentsCmp?.deletePayment(r.source);
    if (r.type === 'invoice') this.invoicesCmp?.deleteInvoice(r.source);
    if (r.type === 'expense') this.expensesCmp?.deleteExpense(r.source);
    if (r.type === 'other') this.otherCmp?.deletePayment(r.source);
  }

  canEdit(r: LedgerRow): boolean {
    return this.canCreate(r.type);
  }

  /** Historia ya malipo: fundi → modal; supplier → ukurasa wa supplier ledger. */
  canShowHistory(r: LedgerRow): boolean {
    if (r.type === 'labour') return !!(r.source.paidTo?.id || r.source.paidToId);
    if (r.type === 'invoice') return !!(r.source.supplier?.id || r.source.supplierId);
    return false;
  }

  openHistory(r: LedgerRow): void {
    if (r.type === 'labour') this.paymentsCmp?.openHistory(r.source);
    if (r.type === 'invoice') {
      const id = r.source.supplier?.id || r.source.supplierId;
      if (id) this.router.navigate(['/suppliers', id, 'ledger'], { queryParams: { projectId: this.projectId } });
    }
  }

  payTechnician(r: LedgerRow): void { this.paymentsCmp?.markAsPaid(r.source); }
  verifyFingerprint(r: LedgerRow): void { this.paymentsCmp?.openFingerprint(r.source, 'verify'); }
  approveInvoice(r: LedgerRow): void { this.invoicesCmp?.approve(r.source); }
  approvePayment(r: LedgerRow): void { this.paymentsCmp?.approvePayment(r.source); }
  /** workflow step allowed for this user (API `myActions` of the underlying record) */
  can(r: LedgerRow, action: string): boolean { return Array.isArray(r?.source?.myActions) && r.source.myActions.includes(action); }
  invoicePayments(r: LedgerRow): void { this.invoicesCmp?.openPaymentModal(r.source); }
}
