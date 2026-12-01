import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FinanceService } from '../../../core/services/domain.services';
import { ReportPreviewComponent } from '../report-preview/report-preview.component';
import { REPORT_COLORS, ReportDef, downloadReportExcel, downloadReportPdf, safeFileName } from '../../utils/payment-reports';
import { technicianPaymentsSection } from '../../utils/payment-report-builders';

/**
 * Historia ya malipo ya fundi mmoja — kwa projects zote (au project moja tu).
 * Inaonyeshwa kama modal: <app-technician-payment-history [technicianId]="id" (closed)="...">
 */
@Component({
  selector: 'app-technician-payment-history',
  standalone: true,
  imports: [CommonModule, FormsModule, ReportPreviewComponent],
  template: `
    <div class="tph-overlay" (click)="closed.emit()"></div>
    <div class="tph-modal">
      <div class="tph-header">
        <div>
          <h6 class="mb-0"><i class="fa fa-history me-2 text-primary"></i>Payment History</h6>
          <div class="small text-muted" *ngIf="technician">
            <i class="fa fa-helmet-safety me-1"></i>{{ technician.name }}
            <span *ngIf="technician.phone"> · {{ technician.phone }}</span>
          </div>
        </div>
        <div class="d-flex align-items-center gap-2">
          <button class="btn btn-outline-secondary btn-sm" (click)="preview()" [disabled]="loading" title="Preview PDF">
            <i class="fa fa-eye me-1"></i> Preview
          </button>
          <button class="btn btn-outline-danger btn-sm" (click)="downloadPdf()" [disabled]="loading" title="Download PDF">
            <i class="fa fa-file-pdf me-1"></i> PDF
          </button>
          <button class="btn btn-outline-success btn-sm" (click)="downloadExcel()" [disabled]="loading" title="Download Excel">
            <i class="fa fa-file-excel me-1"></i> Excel
          </button>
          <button class="tph-close" (click)="closed.emit()"><i class="fa fa-times"></i></button>
        </div>
      </div>

      <div class="tph-body">
        <div *ngIf="loading" class="text-center py-5"><div class="spinner-border text-primary"></div></div>

        <ng-container *ngIf="!loading">
          <div class="row g-2 mb-3">
            <div class="col-6 col-md-3"><div class="tph-stat"><div class="lbl">Payments</div><div class="val">{{ summary.count }}</div></div></div>
            <div class="col-6 col-md-3"><div class="tph-stat"><div class="lbl">Total</div><div class="val">{{ fmt(summary.total) }}</div></div></div>
            <div class="col-6 col-md-3"><div class="tph-stat"><div class="lbl">Paid</div><div class="val text-success">{{ fmt(summary.paid) }}</div></div></div>
            <div class="col-6 col-md-3"><div class="tph-stat"><div class="lbl">Outstanding</div><div class="val" [class.text-danger]="summary.outstanding > 0">{{ fmt(summary.outstanding) }}</div></div></div>
          </div>

          <div class="d-flex align-items-center gap-3 mb-2" *ngIf="projectId">
            <label class="small mb-0"><input type="radio" name="tphScope" [value]="'project'" [(ngModel)]="scope" (change)="load()"> This project</label>
            <label class="small mb-0"><input type="radio" name="tphScope" [value]="'all'" [(ngModel)]="scope" (change)="load()"> All projects</label>
          </div>

          <div class="table-responsive">
            <table class="table table-sm table-hover align-middle mb-0">
              <thead>
                <tr>
                  <th>Date</th>
                  <th *ngIf="scope === 'all'">Project</th>
                  <th>Work / Description</th>
                  <th class="text-right">Qty × Rate</th>
                  <th class="text-right">Amount</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let p of payments">
                  <td class="text-nowrap small">{{ p.date | date: 'dd MMM yyyy' }}</td>
                  <td class="small" *ngIf="scope === 'all'">{{ p.project?.name || '—' }}</td>
                  <td>
                    <div class="small fw-medium">{{ p.jobRate?.title || p.description }}</div>
                    <div class="xsmall text-muted" *ngIf="p.jobRate">{{ p.description }}</div>
                    <div class="xsmall text-muted" *ngIf="p.activity">{{ p.activity.name }}</div>
                  </td>
                  <td class="text-right small text-nowrap">
                    <ng-container *ngIf="p.jobRateId">{{ fmt(p.quantity) }} {{ p.unit }} × {{ fmt(p.unitRate) }}</ng-container>
                    <span *ngIf="!p.jobRateId" class="text-muted">—</span>
                  </td>
                  <td class="text-right fw-semibold text-nowrap">{{ fmt(p.amount) }}</td>
                  <td class="text-nowrap">
                    <span class="tph-badge" [ngClass]="p.status === 'Paid' ? 'ok' : p.status === 'Overdue' ? 'bad' : 'pending'">{{ p.status }}</span>
                    <i *ngIf="p.biometricVerified" class="bi bi-fingerprint text-success ms-1" title="Paid with fingerprint confirmation"></i>
                  </td>
                </tr>
                <tr *ngIf="!payments.length">
                  <td colspan="6" class="text-center text-muted py-4">No payments recorded for this technician</td>
                </tr>
              </tbody>
            </table>
          </div>
        </ng-container>
      </div>
    </div>

    <app-report-preview *ngIf="report" [report]="report" (closed)="report = null"></app-report-preview>
  `,
  styles: [
    `
      .tph-overlay { position: fixed; inset: 0; background: rgba(17, 24, 39, 0.5); z-index: 1060; }
      .tph-modal { position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 880px; max-width: 95vw; max-height: 88vh; background: #fff; border-radius: 12px; z-index: 1061; display: flex; flex-direction: column; box-shadow: 0 20px 50px rgba(0, 0, 0, 0.2); }
      .tph-header { display: flex; align-items: flex-start; justify-content: space-between; padding: 16px 20px; border-bottom: 1px solid #f3f4f6; }
      .tph-body { padding: 16px 20px; overflow-y: auto; }
      .tph-close { width: 30px; height: 30px; border-radius: 8px; border: none; background: #f3f4f6; color: #6b7280; cursor: pointer; }
      .tph-stat { border: 1px solid #e5e7eb; border-radius: 10px; padding: 8px 12px; }
      .tph-stat .lbl { font-size: 11px; color: #6b7280; }
      .tph-stat .val { font-size: 1.05rem; font-weight: 700; }
      th { font-size: 10px; text-transform: uppercase; color: #6b7280; letter-spacing: 0.5px; white-space: nowrap; }
      .xsmall { font-size: 11px; }
      .tph-badge { font-size: 11px; font-weight: 600; padding: 2px 9px; border-radius: 12px; }
      .tph-badge.ok { background: #f0fdf4; color: #16a34a; }
      .tph-badge.pending { background: #fff7ed; color: #ea580c; }
      .tph-badge.bad { background: #fef2f2; color: #ef4444; }
    `,
  ],
})
export class TechnicianPaymentHistoryComponent implements OnChanges {
  @Input() technicianId!: string;
  /** Kama imewekwa, historia inaanza na project hii tu (kuna chaguo la "All projects"). */
  @Input() projectId?: string;
  @Output() closed = new EventEmitter<void>();

  loading = false;
  technician: any = null;
  payments: any[] = [];
  summary: any = { count: 0, total: 0, paid: 0, outstanding: 0 };
  scope: 'project' | 'all' = 'all';

  constructor(private financeSvc: FinanceService) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['projectId']) this.scope = this.projectId ? 'project' : 'all';
    if (this.technicianId) this.load();
  }

  load(): void {
    this.loading = true;
    const params = this.scope === 'project' && this.projectId ? { projectId: this.projectId } : undefined;
    this.financeSvc.getTechnicianPayments(this.technicianId, params).subscribe({
      next: (res: any) => {
        const d = res?.data || {};
        this.technician = d.technician;
        this.payments = d.payments || [];
        this.summary = d.summary || this.summary;
        this.loading = false;
      },
      error: () => (this.loading = false),
    });
  }

  report: ReportDef | null = null;

  private buildReport(): ReportDef {
    const t = this.technician || {};
    const all = this.scope === 'all';
    const projectName = !all && this.payments[0]?.project?.name ? this.payments[0].project.name : '';
    return {
      title: 'Technician Payment History',
      subtitle: `${t.name || 'Technician'}${t.phone ? '  —  ' + t.phone : ''}`,
      meta: [all ? 'Scope: all projects' : `Scope: ${projectName || 'this project'}`],
      cards: [
        { label: 'Payments', value: this.summary.count, kind: 'count', color: REPORT_COLORS.gray },
        { label: 'Total', value: this.summary.total, color: REPORT_COLORS.blue },
        { label: 'Paid', value: this.summary.paid, color: REPORT_COLORS.green },
        { label: 'Outstanding', value: this.summary.outstanding, color: REPORT_COLORS.red },
      ],
      sections: [technicianPaymentsSection(this.payments, { showTechnician: false, showProject: all, title: 'Payments' })],
      orientation: 'landscape',
      fileName: `payment-history-${safeFileName(t.name || this.technicianId)}-${new Date().toISOString().slice(0, 10)}`,
    };
  }

  preview(): void {
    this.report = this.buildReport();
  }

  async downloadPdf(): Promise<void> {
    await downloadReportPdf(this.buildReport());
  }

  downloadExcel(): void {
    downloadReportExcel(this.buildReport());
  }

  fmt(n: any): string {
    return (+n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
  }
}
