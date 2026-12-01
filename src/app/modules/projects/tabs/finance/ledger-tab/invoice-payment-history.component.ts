import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FinanceService, SupplierService } from '../../../../../core/services/domain.services';
import { AuthService } from '../../../../../core/services/auth.service';
import { AttachmentService } from '../../../../../core/services/attachment.service';
import { AttachmentsModalComponent } from '../../../../../shared/components/attachments/attachments-modal.component';
import { ReportPreviewComponent } from '../../../../../shared/components/report-preview/report-preview.component';
import { REPORT_COLORS, ReportDef, fmtDate, safeFileName } from '../../../../../shared/utils/payment-reports';
import { invoicePaymentHistorySection } from '../../../../../shared/utils/payment-report-builders';

/**
 * Historia ya malipo YOTE yaliyofanywa kwa invoices za suppliers kwenye project:
 * tarehe, invoice, supplier, njia ya malipo, reference, aliyerekodi na viambatisho.
 */
@Component({
  selector: 'app-invoice-payment-history',
  standalone: true,
  imports: [CommonModule, FormsModule, AttachmentsModalComponent, ReportPreviewComponent],
  template: `
<div class="iph-backdrop" (click)="closed.emit()"></div>
<div class="iph-wrap">
  <div class="iph-panel">
    <div class="iph-head">
      <div>
        <h6 class="mb-0 fw-bold"><i class="fa fa-clock-rotate-left me-2 text-success"></i>Invoice Payment History</h6>
        <div class="small text-muted">{{ projectName || 'Every payment made against supplier invoices' }}</div>
      </div>
      <div class="d-flex gap-2">
        <button class="btn btn-sm btn-outline-secondary" (click)="openReport()" [disabled]="!filtered.length"><i class="fa fa-file-pdf me-1"></i>Report</button>
        <button class="btn btn-sm btn-light" (click)="closed.emit()"><i class="fa fa-times"></i></button>
      </div>
    </div>

    <div class="iph-filters">
      <select class="form-control form-control-sm" [(ngModel)]="supplierId" (ngModelChange)="load()" style="max-width:220px">
        <option value="">All suppliers</option>
        <option *ngFor="let s of suppliers" [value]="s.id">{{ s.name }}</option>
      </select>
      <input type="date" class="form-control form-control-sm" style="max-width:150px" [(ngModel)]="from" (ngModelChange)="load()" title="From">
      <input type="date" class="form-control form-control-sm" style="max-width:150px" [(ngModel)]="to" (ngModelChange)="load()" title="To">
      <select class="form-control form-control-sm" [(ngModel)]="method" style="max-width:160px">
        <option value="">All methods</option>
        <option *ngFor="let m of methods" [value]="m">{{ m }}</option>
      </select>
      <input class="form-control form-control-sm" style="max-width:220px" [(ngModel)]="search" placeholder="Search invoice, reference...">
      <button class="btn btn-sm btn-outline-secondary" *ngIf="supplierId || from || to || method || search" (click)="clear()">Clear</button>
    </div>

    <div class="iph-cards">
      <div><span>Payments</span><b>{{ filtered.length }}</b></div>
      <div><span>Total paid</span><b class="text-success">{{ money(totalPaid) }} TZS</b></div>
      <div><span>Invoices</span><b>{{ invoiceCount }}</b></div>
      <div><span>Suppliers</span><b>{{ supplierCount }}</b></div>
    </div>

    <div class="iph-body">
      <div *ngIf="loading" class="text-center py-5"><div class="spinner-border text-primary"></div></div>
      <table class="table table-sm align-middle mb-0" *ngIf="!loading">
        <thead>
          <tr><th>Date</th><th>Invoice</th><th>Supplier</th><th>Method</th><th>Reference</th><th>Recorded by</th><th class="text-end">Amount (TZS)</th><th class="text-end">Invoice status</th><th></th></tr>
        </thead>
        <tbody>
          <tr *ngFor="let p of filtered">
            <td class="text-nowrap">{{ fmt(p.date) }}</td>
            <td class="fw-600">{{ p.invoice?.invoiceNo }}<div class="small text-muted text-truncate" style="max-width:220px" [title]="p.invoice?.description">{{ p.invoice?.description }}</div></td>
            <td>{{ p.invoice?.supplier?.name || '—' }}</td>
            <td>{{ p.method || '—' }}</td>
            <td>{{ p.reference || '—' }}</td>
            <td class="small">{{ p.createdBy ? p.createdBy.firstName + ' ' + p.createdBy.lastName : '—' }}</td>
            <td class="text-end fw-600 text-success">{{ money(p.amount) }}</td>
            <td class="text-end"><span class="badge" [ngClass]="p.invoice?.status === 'Paid' ? 'bg-success' : 'bg-info text-dark'">{{ p.invoice?.status }}</span></td>
            <td class="text-end">
              <button class="btn btn-xs btn-outline-secondary" title="Attachments (bank slip / remittance)" (click)="openAtt(p)">
                <i class="fa fa-paperclip"></i><span class="badge bg-primary ms-1" *ngIf="attCounts[p.id]">{{ attCounts[p.id] }}</span>
              </button>
            </td>
          </tr>
          <tr *ngIf="!filtered.length"><td colspan="9" class="text-center text-muted py-5">No invoice payments found.</td></tr>
        </tbody>
        <tfoot *ngIf="filtered.length">
          <tr><td colspan="6" class="text-end fw-bold">Total paid</td><td class="text-end fw-bold text-success">{{ money(totalPaid) }}</td><td colspan="2"></td></tr>
        </tfoot>
      </table>
    </div>
  </div>
</div>

<app-attachments-modal *ngIf="att" entityType="invoice_payment" [entityId]="att.id" [heading]="att.heading"
  hint="Bank slip, remittance advice or cheque copy" [canEdit]="auth.hasPermission('payment:create')"
  (countChange)="setAttCount($event)" (closed)="att = null"></app-attachments-modal>

<app-report-preview *ngIf="report" [report]="report" (closed)="report = null"></app-report-preview>
  `,
  styles: [`
    .iph-backdrop { position:fixed; inset:0; background:rgba(15,23,42,.55); z-index:1050; backdrop-filter:blur(2px); }
    .iph-wrap { position:fixed; inset:0; z-index:1055; display:flex; align-items:center; justify-content:center; padding:20px; pointer-events:none; }
    .iph-panel { pointer-events:auto; background:#fff; width:100%; max-width:1180px; height:90vh; border-radius:14px; display:flex; flex-direction:column; overflow:hidden; box-shadow:0 20px 50px rgba(0,0,0,.25); }
    .iph-head { padding:14px 20px; border-bottom:1px solid #eef2f7; display:flex; justify-content:space-between; align-items:center; }
    .iph-filters { padding:10px 20px; display:flex; flex-wrap:wrap; gap:8px; border-bottom:1px solid #f1f5f9; background:#fafbfc; }
    .iph-cards { padding:12px 20px; display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:10px; }
    .iph-cards > div { border:1px solid #eef2f7; border-radius:10px; padding:8px 12px; display:flex; flex-direction:column; background:#f8fafc; }
    .iph-cards span { font-size:11px; color:#64748b; text-transform:uppercase; letter-spacing:.03em; }
    .iph-cards b { font-size:16px; }
    .iph-body { flex:1; overflow:auto; padding:0 20px 16px; }
    .iph-body thead th { position:sticky; top:0; background:#fff; z-index:1; font-size:12px; color:#64748b; }
    .btn-xs { padding:2px 7px; font-size:12px; }
  `],
})
export class InvoicePaymentHistoryComponent implements OnInit {
  @Input() projectId!: string;
  @Input() projectName = '';
  @Output() closed = new EventEmitter<void>();

  payments: any[] = [];
  suppliers: any[] = [];
  loading = false;

  supplierId = '';
  from = '';
  to = '';
  method = '';
  search = '';
  readonly methods = ['Bank transfer', 'Cheque', 'Cash', 'Mobile money'];

  attCounts: Record<string, number> = {};
  att: { id: string; heading: string } | null = null;
  report: ReportDef | null = null;

  constructor(
    private financeSvc: FinanceService,
    private supplierSvc: SupplierService,
    private attachmentSvc: AttachmentService,
    public auth: AuthService,
  ) {}

  ngOnInit(): void {
    this.supplierSvc.getAll().subscribe({
      next: (res: any) => (this.suppliers = res?.data?.suppliers || res?.data?.rows || res?.data || []),
    });
    this.load();
  }

  load(): void {
    this.loading = true;
    const params: any = {};
    if (this.supplierId) params.supplierId = this.supplierId;
    if (this.from) params.from = this.from;
    if (this.to) params.to = this.to;
    this.financeSvc.getAllInvoicePayments(this.projectId, params).subscribe({
      next: (res: any) => {
        this.payments = res?.data?.payments || [];
        this.loading = false;
        this.attachmentSvc
          .counts('invoice_payment', this.projectId, this.payments.map((p) => p.id))
          .subscribe((c) => (this.attCounts = c));
      },
      error: () => {
        this.payments = [];
        this.loading = false;
      },
    });
  }

  clear(): void {
    this.supplierId = this.from = this.to = this.method = this.search = '';
    this.load();
  }

  get filtered(): any[] {
    const q = this.search.trim().toLowerCase();
    return this.payments.filter((p) => {
      if (this.method && p.method !== this.method) return false;
      if (!q) return true;
      return [p.invoice?.invoiceNo, p.invoice?.description, p.invoice?.supplier?.name, p.reference, p.method]
        .some((v) => String(v || '').toLowerCase().includes(q));
    });
  }

  get totalPaid(): number {
    return this.filtered.reduce((s, p) => s + (+p.amount || 0), 0);
  }

  get invoiceCount(): number {
    return new Set(this.filtered.map((p) => p.invoiceId)).size;
  }

  get supplierCount(): number {
    return new Set(this.filtered.map((p) => p.invoice?.supplierId).filter(Boolean)).size;
  }

  openAtt(p: any): void {
    this.att = { id: p.id, heading: `${this.money(p.amount)} TZS — invoice ${p.invoice?.invoiceNo} · ${this.fmt(p.date)}` };
  }

  setAttCount(n: number): void {
    if (this.att) this.attCounts = { ...this.attCounts, [this.att.id]: n };
  }

  openReport(): void {
    const list = this.filtered;
    const meta: string[] = [];
    const sup = this.suppliers.find((s) => s.id === this.supplierId);
    const parts = [
      this.from || this.to ? `Period: ${this.from || 'start'} to ${this.to || 'now'}` : 'Period: All time',
      sup ? `Supplier: ${sup.name}` : '',
      this.method ? `Method: ${this.method}` : '',
      this.search.trim() ? `Search: "${this.search.trim()}"` : '',
    ].filter(Boolean);
    meta.push(parts.join('   ·   '));
    this.report = {
      title: 'Invoice Payment History',
      subtitle: this.projectName || 'Project',
      meta,
      cards: [
        { label: 'Payments', value: list.length, kind: 'count', color: REPORT_COLORS.gray },
        { label: 'Total paid', value: this.totalPaid, color: REPORT_COLORS.green },
        { label: 'Invoices', value: this.invoiceCount, kind: 'count', color: REPORT_COLORS.purple },
        { label: 'Suppliers', value: this.supplierCount, kind: 'count', color: REPORT_COLORS.blue },
      ],
      sections: [invoicePaymentHistorySection(list.map((p) => ({ invoice: p.invoice || {}, payment: p })))],
      orientation: 'landscape',
      fileName: `invoice-payment-history-${safeFileName(this.projectName || this.projectId)}-${new Date().toISOString().slice(0, 10)}`,
    };
  }

  money(n: any): string {
    return (+n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
  }

  fmt(d: any): string {
    return fmtDate(d);
  }
}
