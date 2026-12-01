import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { firstValueFrom, forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import Swal from 'sweetalert2';
import { FinanceService } from '../../../../../core/services/domain.services';
import { AuthService } from '../../../../../core/services/auth.service';
import { ReportPreviewComponent } from '../../../../../shared/components/report-preview/report-preview.component';
import { AttachmentsModalComponent } from '../../../../../shared/components/attachments/attachments-modal.component';
import { AttachmentEntity, AttachmentService } from '../../../../../core/services/attachment.service';
import { REPORT_COLORS, ReportDef, fmtDate, safeFileName } from '../../../../../shared/utils/payment-reports';

/**
 * IPC — Interim Payment Certificates: vyeti vya malipo ya awamu kutoka kwa mteja.
 * Kiasi (retention, VAT, net) kinakokotolewa hapa kwa preview na tena na backend.
 */
@Component({
  selector: 'app-ipc-tab',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, ReportPreviewComponent, AttachmentsModalComponent],
  templateUrl: './ipc-tab.component.html',
  styleUrls: ['./ipc-tab.component.css'],
})
export class IpcTabComponent implements OnChanges {
  @Input() projectId!: string;
  /** Hutolewa IPC zinapobadilika (Finance overview / retention zijisasishe) */
  @Output() changed = new EventEmitter<void>();

  loading = false;
  ipcs: any[] = [];
  summary: any = {};
  project: any = null;
  nextIpcNo = 'IPC-01';

  search = '';
  statusFilter = '';
  readonly formStatuses = ['Draft', 'Submitted', 'Certified', 'Rejected'];
  readonly allStatuses = ['Draft', 'Submitted', 'Certified', 'Partially Paid', 'Paid', 'Rejected'];

  // IPC form
  showModal = false;
  editItem: any = null;
  form!: FormGroup;
  saving = false;

  // Receipts (malipo kutoka kwa mteja)
  receiptsIpc: any = null;
  receipts: any[] = [];
  loadingReceipts = false;
  receiptForm!: FormGroup;
  savingReceipt = false;
  readonly methods = ['Bank transfer', 'Cheque', 'Cash', 'Mobile money'];

  // Ripoti
  report: ReportDef | null = null;
  buildingReport = false;

  // Attachments (cheti kilichosainiwa, valuation, uthibitisho wa malipo)
  attCounts: Record<string, number> = {};
  receiptAttCounts: Record<string, number> = {};
  att: { type: AttachmentEntity; id: string; heading: string; hint: string } | null = null;

  constructor(
    private fb: FormBuilder,
    private financeSvc: FinanceService,
    public auth: AuthService,
    private attachmentSvc: AttachmentService,
  ) {}

  openAttachments(type: AttachmentEntity, id: string, heading: string, hint: string): void {
    this.att = { type, id, heading, hint };
  }

  setIpcAttCount(id: string, n: number): void {
    this.attCounts = { ...this.attCounts, [id]: n };
  }

  receiptHeading(r: any): string {
    return `${this.receiptsIpc?.ipcNo} — ${this.fmt(r.amount)} TZS received ${fmtDate(r.date)}`;
  }

  onAttCount(n: number): void {
    if (!this.att) return;
    if (this.att.type === 'ipc') this.attCounts = { ...this.attCounts, [this.att.id]: n };
    else this.receiptAttCounts = { ...this.receiptAttCounts, [this.att.id]: n };
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['projectId'] && this.projectId) this.load();
  }

  get canCreate() { return this.auth.hasPermission('finance:create'); }
  get canUpdate() { return this.auth.hasPermission('finance:update'); }
  get canDelete() { return this.auth.hasPermission('finance:delete'); }

  load(): void {
    this.loading = true;
    this.financeSvc.getIpcs(this.projectId).subscribe({
      next: (res: any) => {
        const d = res?.data || {};
        this.ipcs = d.ipcs || [];
        this.summary = d.summary || {};
        this.project = d.project;
        this.nextIpcNo = d.nextIpcNo || 'IPC-01';
        this.loading = false;
        this.attachmentSvc.counts('ipc', this.projectId, this.ipcs.map((i) => i.id)).subscribe((c) => (this.attCounts = c));
      },
      error: () => (this.loading = false),
    });
  }

  get filtered(): any[] {
    const t = this.search.trim().toLowerCase();
    return this.ipcs.filter((i) => {
      if (this.statusFilter && i.status !== this.statusFilter) return false;
      if (!t) return true;
      return `${i.ipcNo} ${i.description || ''} ${i.certifiedBy || ''}`.toLowerCase().includes(t);
    });
  }

  fmt(n: any): string {
    return (+n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
  }

  statusClass(s: string): string {
    return (
      {
        Draft: 'st-draft',
        Submitted: 'st-submitted',
        Certified: 'st-certified',
        'Partially Paid': 'st-partial',
        Paid: 'st-paid',
        Rejected: 'st-rejected',
      } as any
    )[s] || 'st-draft';
  }

  isCertified(i: any): boolean {
    return ['Certified', 'Partially Paid', 'Paid'].includes(i.status);
  }

  // ── Form ──────────────────────────────────────────────────
  private today(): string {
    return new Date().toISOString().slice(0, 10);
  }

  private defaultsFromLast(): any {
    const last = this.ipcs[this.ipcs.length - 1];
    return {
      retentionPct: last ? +last.retentionPct : 10,
      vatPct: last ? +last.vatPct : 0,
      periodFrom: last?.periodTo || '',
    };
  }

  openAdd(): void {
    this.editItem = null;
    const d = this.defaultsFromLast();
    this.form = this.fb.group({
      ipcNo: [this.nextIpcNo, Validators.required],
      description: [''],
      periodFrom: [d.periodFrom],
      periodTo: [''],
      submittedDate: [this.today()],
      status: ['Submitted', Validators.required],
      certifiedDate: [''],
      certifiedBy: [''],
      workDone: [null, [Validators.required, Validators.min(0)]],
      materialsOnSite: [0, Validators.min(0)],
      retentionPct: [d.retentionPct, [Validators.required, Validators.min(0), Validators.max(100)]],
      retentionRelease: [0, Validators.min(0)],
      advanceRecovery: [0, Validators.min(0)],
      otherDeductions: [0, Validators.min(0)],
      vatPct: [d.vatPct, [Validators.min(0), Validators.max(100)]],
      notes: [''],
    });
    this.wireStatus();
    this.showModal = true;
  }

  openEdit(i: any): void {
    this.editItem = i;
    const status = ['Partially Paid', 'Paid'].includes(i.status) ? 'Certified' : i.status;
    this.form = this.fb.group({
      ipcNo: [i.ipcNo, Validators.required],
      description: [i.description || ''],
      periodFrom: [i.periodFrom || ''],
      periodTo: [i.periodTo || ''],
      submittedDate: [i.submittedDate || ''],
      status: [status, Validators.required],
      certifiedDate: [i.certifiedDate || ''],
      certifiedBy: [i.certifiedBy || ''],
      workDone: [+i.workDone, [Validators.required, Validators.min(0)]],
      materialsOnSite: [+i.materialsOnSite, Validators.min(0)],
      retentionPct: [+i.retentionPct, [Validators.required, Validators.min(0), Validators.max(100)]],
      retentionRelease: [+i.retentionRelease, Validators.min(0)],
      advanceRecovery: [+i.advanceRecovery, Validators.min(0)],
      otherDeductions: [+i.otherDeductions, Validators.min(0)],
      vatPct: [+i.vatPct, [Validators.min(0), Validators.max(100)]],
      notes: [i.notes || ''],
    });
    // IPC yenye malipo tayari lazima ibaki certified
    if (+i.received > 0) this.form.get('status')?.disable({ emitEvent: false });
    this.wireStatus();
    this.showModal = true;
  }

  /** Certified date inahitajika IPC ikiwa Certified */
  private wireStatus(): void {
    const apply = (s: string) => {
      const c = this.form.get('certifiedDate');
      c?.setValidators(s === 'Certified' ? [Validators.required] : []);
      c?.updateValueAndValidity({ emitEvent: false });
      if (s === 'Certified' && !c?.value) c?.setValue(this.today(), { emitEvent: false });
    };
    apply(this.form.get('status')?.value);
    this.form.get('status')?.valueChanges.subscribe(apply);
  }

  closeModal(): void {
    this.showModal = false;
  }

  /** Hesabu za IPC (sawa na backend) kwa preview kwenye fomu */
  get calc() {
    const v = this.form?.getRawValue() || {};
    const n = (x: any) => +x || 0;
    const gross = n(v.workDone) + n(v.materialsOnSite);
    const retention = Math.round(gross * n(v.retentionPct)) / 100;
    const subtotal = gross - retention + n(v.retentionRelease) - n(v.advanceRecovery) - n(v.otherDeductions);
    const vat = Math.round(subtotal * n(v.vatPct)) / 100;
    return { gross, retention, subtotal, vat, net: subtotal + vat };
  }

  get prevCumulative(): number {
    const list = this.ipcs.filter((i) => this.isCertified(i) && i.id !== this.editItem?.id);
    return list.reduce((s, i) => s + (+i.gross || 0), 0);
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.calc.net < 0) {
      Swal.fire('Check the figures', 'Deductions are larger than the certified amount — net payable is negative.', 'warning');
      return;
    }
    this.saving = true;
    const val = this.form.getRawValue();
    const call = this.editItem
      ? this.financeSvc.updateIpc(this.projectId, this.editItem.id, val)
      : this.financeSvc.createIpc(this.projectId, val);
    call.subscribe({
      next: (res: any) => {
        this.saving = false;
        this.showModal = false;
        this.load();
        this.changed.emit();
        Swal.fire({ icon: 'success', title: res?.message || 'Saved!', timer: 1500, showConfirmButton: false });
      },
      error: (err: any) => {
        this.saving = false;
        Swal.fire('Error', err?.error?.message || 'Failed to save IPC.', 'error');
      },
    });
  }

  remove(i: any): void {
    Swal.fire({
      title: `Delete ${i.ipcNo}?`,
      text: 'This cannot be undone.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      confirmButtonText: 'Yes, delete',
    }).then((r) => {
      if (!r.isConfirmed) return;
      this.financeSvc.deleteIpc(this.projectId, i.id).subscribe({
        next: () => {
          this.load();
          this.changed.emit();
          Swal.fire({ icon: 'success', title: 'Deleted!', timer: 1200, showConfirmButton: false });
        },
        error: (err: any) => Swal.fire('Error', err?.error?.message || 'Failed.', 'error'),
      });
    });
  }

  // ── Receipts (malipo kutoka kwa mteja) ───────────────────────
  openReceipts(i: any): void {
    this.receiptsIpc = i;
    this.receipts = [];
    this.resetReceiptForm(i);
    this.loadReceipts();
  }

  private resetReceiptForm(i: any): void {
    this.receiptForm = this.fb.group({
      amount: [Math.max(0, +i.balance || 0), [Validators.required, Validators.min(0.01)]],
      date: [this.today(), Validators.required],
      method: ['Bank transfer'],
      reference: [''],
      notes: [''],
    });
  }

  loadReceipts(): void {
    if (!this.receiptsIpc) return;
    this.loadingReceipts = true;
    this.financeSvc.getIpcReceipts(this.projectId, this.receiptsIpc.id).subscribe({
      next: (res: any) => {
        this.receipts = res?.data?.receipts || [];
        this.attachmentSvc
          .counts('ipc_receipt', this.projectId, this.receipts.map((r) => r.id))
          .subscribe((c) => (this.receiptAttCounts = c));
        if (res?.data?.ipc) this.receiptsIpc = { ...this.receiptsIpc, ...res.data.ipc };
        this.loadingReceipts = false;
      },
      error: () => (this.loadingReceipts = false),
    });
  }

  closeReceipts(): void {
    this.receiptsIpc = null;
  }

  addReceipt(): void {
    if (this.receiptForm.invalid) {
      this.receiptForm.markAllAsTouched();
      return;
    }
    this.savingReceipt = true;
    this.financeSvc.addIpcReceipt(this.projectId, this.receiptsIpc.id, this.receiptForm.value).subscribe({
      next: (res: any) => {
        this.savingReceipt = false;
        this.receiptsIpc = { ...this.receiptsIpc, ...(res?.data?.ipc || {}) };
        this.resetReceiptForm(this.receiptsIpc);
        this.loadReceipts();
        this.load();
        this.changed.emit();
        Swal.fire({ icon: 'success', title: res?.message || 'Recorded!', timer: 1400, showConfirmButton: false });
      },
      error: (err: any) => {
        this.savingReceipt = false;
        Swal.fire('Error', err?.error?.message || 'Failed to record payment.', 'error');
      },
    });
  }

  deleteReceipt(r: any): void {
    Swal.fire({
      title: 'Remove this receipt?',
      text: `${this.fmt(r.amount)} TZS received on ${fmtDate(r.date)}`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      confirmButtonText: 'Yes, remove',
    }).then((x) => {
      if (!x.isConfirmed) return;
      this.financeSvc.deleteIpcReceipt(this.projectId, this.receiptsIpc.id, r.id).subscribe({
        next: (res: any) => {
          this.receiptsIpc = { ...this.receiptsIpc, ...(res?.data?.ipc || {}) };
          this.resetReceiptForm(this.receiptsIpc);
          this.loadReceipts();
          this.load();
          this.changed.emit();
        },
        error: (err: any) => Swal.fire('Error', err?.error?.message || 'Failed.', 'error'),
      });
    });
  }

  // ── Ripoti: IPC register + receipts (preview / PDF / Excel) ──
  async openReport(): Promise<void> {
    this.buildingReport = true;
    try {
      const list = this.filtered;
      const withReceipts = list.filter((i) => +i.received > 0);
      const receiptLists = withReceipts.length
        ? await firstValueFrom(
            forkJoin(
              withReceipts.map((i) =>
                this.financeSvc.getIpcReceipts(this.projectId, i.id).pipe(
                  map((res: any) => (res?.data?.receipts || []).map((r: any) => ({ ipc: i, r }))),
                  catchError(() => of([])),
                ),
              ),
            ),
          )
        : [];
      const receipts = receiptLists.flat().sort((a: any, b: any) => String(a.r.date).localeCompare(String(b.r.date)));
      const s = this.summary;
      const proj = this.project ? `${this.project.projectCode ? this.project.projectCode + ' — ' : ''}${this.project.name}` : 'Project';
      const sum = (f: (i: any) => number) => list.reduce((t, i) => t + (f(i) || 0), 0);

      this.report = {
        title: 'Interim Payment Certificates (IPC)',
        subtitle: proj,
        meta: [
          `Contract sum: ${this.fmt(s.contractSum)} TZS` +
            (s.progressPct != null ? `   ·   Certified to date: ${this.fmt(s.progressPct)}% of contract` : '') +
            (this.statusFilter ? `   ·   Status: ${this.statusFilter}` : ''),
        ],
        cards: [
          { label: 'Certified (gross)', value: s.certifiedGross, color: REPORT_COLORS.blue },
          { label: 'Net certified', value: s.netCertified, color: REPORT_COLORS.purple },
          { label: 'Received', value: s.received, color: REPORT_COLORS.green },
          { label: 'Outstanding', value: s.outstanding, color: REPORT_COLORS.red },
          { label: 'Retention held', value: s.retentionBalance, color: REPORT_COLORS.amber },
        ],
        sections: [
          {
            title: 'IPC Register',
            color: REPORT_COLORS.blue,
            head: ['IPC No', 'Period', 'Certified', 'Work Done', 'Cumulative', 'Retention', 'Deductions', 'VAT', 'Net Payable', 'Received', 'Balance', 'Status'],
            body: list.map((i) => [
              i.ipcNo,
              i.periodFrom || i.periodTo ? `${fmtDate(i.periodFrom)} – ${fmtDate(i.periodTo)}` : '—',
              i.certifiedDate ? `${fmtDate(i.certifiedDate)}${i.certifiedBy ? ' · ' + i.certifiedBy : ''}` : '—',
              +i.gross,
              +i.cumulativeCertified,
              +i.retentionAmount - +i.retentionRelease,
              +i.advanceRecovery + +i.otherDeductions,
              +i.vatAmount,
              +i.netAmount,
              +i.received,
              +i.balance,
              i.status,
            ]),
            foot: ['Total', '', '', sum((i) => +i.gross), '', sum((i) => +i.retentionAmount - +i.retentionRelease), sum((i) => +i.advanceRecovery + +i.otherDeductions), sum((i) => +i.vatAmount), sum((i) => +i.netAmount), sum((i) => +i.received), sum((i) => +i.balance), ''],
            moneyCols: [3, 4, 5, 6, 7, 8, 9, 10],
            emptyText: 'No IPCs recorded',
          },
          {
            title: 'Payments Received from Client',
            color: REPORT_COLORS.green,
            head: ['Date', 'IPC No', 'Method', 'Reference', 'Amount', 'Notes'],
            body: receipts.map(({ ipc, r }: any) => [fmtDate(r.date), ipc.ipcNo, r.method || '—', r.reference || '—', +r.amount, r.notes || '—']),
            foot: ['', '', '', 'Total', receipts.reduce((t: number, x: any) => t + (+x.r.amount || 0), 0), ''],
            moneyCols: [4],
            emptyText: 'No payments received yet',
          },
        ],
        orientation: 'landscape',
        fileName: `ipc-register-${safeFileName(proj)}-${new Date().toISOString().slice(0, 10)}`,
      };
    } catch (e: any) {
      Swal.fire('Error', e?.message || 'Failed to prepare the report.', 'error');
    } finally {
      this.buildingReport = false;
    }
  }
}
