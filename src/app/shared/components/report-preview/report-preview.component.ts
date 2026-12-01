import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import Swal from 'sweetalert2';
import {
  ReportDef,
  buildReportPdfUrl,
  downloadReportExcel,
  downloadReportPdf,
} from '../../utils/payment-reports';

/**
 * Modal ya ku-preview ripoti (PDF ndani ya iframe) na kuidownload kama PDF au Excel.
 * <app-report-preview *ngIf="report" [report]="report" (closed)="report = null">
 */
@Component({
  selector: 'app-report-preview',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="rp-overlay" (click)="closed.emit()"></div>
    <div class="rp-modal">
      <div class="rp-header">
        <div class="rp-title">
          <i class="fa fa-file-pdf text-danger me-2"></i>
          <div>
            <div class="fw-semibold">{{ report?.title }}</div>
            <div class="small text-muted">{{ report?.subtitle }}</div>
          </div>
        </div>
        <div class="rp-actions">
          <button class="btn btn-outline-success btn-sm" (click)="excel()" [disabled]="!report">
            <i class="fa fa-file-excel me-1"></i> Download Excel
          </button>
          <button class="btn btn-primary btn-sm" (click)="pdf()" [disabled]="!report || busy">
            <i class="fa fa-download me-1"></i> Download PDF
          </button>
          <button class="rp-close" (click)="closed.emit()" title="Close"><i class="fa fa-times"></i></button>
        </div>
      </div>
      <div class="rp-body">
        <div *ngIf="busy" class="rp-loading">
          <div class="spinner-border text-light"></div>
          <div class="mt-2 small">Preparing report…</div>
        </div>
        <iframe *ngIf="!busy && safeUrl" [src]="safeUrl" title="Report preview"></iframe>
      </div>
    </div>
  `,
  styles: [
    `
      .rp-overlay { position: fixed; inset: 0; background: rgba(17, 24, 39, 0.65); z-index: 1080; }
      .rp-modal { position: fixed; top: 4vh; left: 50%; transform: translateX(-50%); width: 1100px; max-width: 96vw; height: 92vh; background: #fff; border-radius: 12px; z-index: 1081; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 24px 60px rgba(0, 0, 0, 0.3); }
      .rp-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 12px 16px; border-bottom: 1px solid #e5e7eb; background: #f8fafc; }
      .rp-title { display: flex; align-items: center; font-size: 14px; }
      .rp-title > i { font-size: 22px; }
      .rp-actions { display: flex; align-items: center; gap: 8px; }
      .rp-close { width: 32px; height: 32px; border-radius: 8px; border: none; background: #e5e7eb; color: #374151; cursor: pointer; }
      .rp-body { flex: 1; background: #525659; position: relative; }
      .rp-body iframe { width: 100%; height: 100%; border: none; }
      .rp-loading { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; color: #fff; }
    `,
  ],
})
export class ReportPreviewComponent implements OnChanges, OnDestroy {
  @Input() report: ReportDef | null = null;
  @Output() closed = new EventEmitter<void>();

  busy = false;
  safeUrl: SafeResourceUrl | null = null;
  private blobUrl: string | null = null;

  constructor(private sanitizer: DomSanitizer) {}

  async ngOnChanges(changes: SimpleChanges): Promise<void> {
    if (!changes['report'] || !this.report) return;
    this.busy = true;
    this.revoke();
    try {
      this.blobUrl = await buildReportPdfUrl(this.report);
      this.safeUrl = this.sanitizer.bypassSecurityTrustResourceUrl(this.blobUrl);
    } catch (e: any) {
      Swal.fire('Error', e?.message || 'Failed to build the report.', 'error');
    } finally {
      this.busy = false;
    }
  }

  async pdf(): Promise<void> {
    if (this.report) await downloadReportPdf(this.report);
  }

  excel(): void {
    if (this.report) downloadReportExcel(this.report);
  }

  private revoke(): void {
    if (this.blobUrl) URL.revokeObjectURL(this.blobUrl);
    this.blobUrl = null;
    this.safeUrl = null;
  }

  ngOnDestroy(): void {
    this.revoke();
  }
}
