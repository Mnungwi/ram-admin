import { Component, Input, Output, EventEmitter, OnChanges, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { FinanceService, ProjectService, TechnicianService } from '../../../../../core/services/domain.services'; // rekebisha idadi ya '../'
import { SearchableSelectComponent } from '../../../../../shared/components/searchable-select/searchable-select.component'; // BADILISHA path/jina
import { AuthService } from '../../../../../core/services/auth.service';
import { PaymentFingerprintDialogComponent, FingerprintMode } from '../payment-fingerprint-dialog/payment-fingerprint-dialog.component';
import Swal from 'sweetalert2';
import { SpendingGuardService } from '../../../../../core/services/spending-guard.service';
import { ApprovalProgressComponent } from '../../../../../shared/components/approval-progress/approval-progress.component';
import { TechnicianPaymentHistoryComponent } from '../../../../../shared/components/technician-payment-history/technician-payment-history.component';

@Component({
  selector: 'app-payments-tab',
  standalone: true,
  imports: [ApprovalProgressComponent, CommonModule, FormsModule, ReactiveFormsModule, SearchableSelectComponent, PaymentFingerprintDialogComponent, TechnicianPaymentHistoryComponent],
  templateUrl: './payments-tab.component.html',
  styleUrls: ['./payments-tab.component.css'],
})
export class PaymentsTabComponent implements OnChanges {
  @Input() projectId!: string;
  /** true = jedwali lake linafichwa (linaonyeshwa na Ledger); modal zake zinabaki zikifanya kazi. */
  @Input() embedded = false;
  myTurnOnly = false;
  /** Hutolewa kila data inapopakiwa upya (Ledger hujisasisha). */
  @Output() dataChange = new EventEmitter<any[]>();

  payments: any[] = [];
  loading = false;

  showModal = false;
  editMode = false;
  selectedPayment: any = null;
  form!: FormGroup;
  saving = false;

  activityOptions: { value: string; label: string }[] = [];
  loadingActivities = false;

  technicianOptions: { value: string; label: string }[] = [];
  loadingTechnicians = false;

  fingerprintTarget: { payment: any; mode: FingerprintMode } | null = null;

  // Job rates (malipo kwa kazi: quantity × unit price)
  jobRates: any[] = [];
  jobOptions: { value: string; label: string; sublabel?: string }[] = [];
  loadingJobs = false;

  // Payment history ya fundi
  historyTechnicianId: string | null = null;

  constructor(
    private fb: FormBuilder,
    private financeSvc: FinanceService,
    private projectSvc: ProjectService,
    private techSvc: TechnicianService,
    public auth: AuthService,
    private spendingGuard: SpendingGuardService,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['projectId'] && this.projectId) {
      this.loadPayments();
    }
  }

  get f() {
    return this.form.controls;
  }

  get totalPaymentsAmount(): number {
    return this.payments.reduce((s, p) => s + parseFloat(p.amount || 0), 0);
  }

  formatAmountInput(event: any, controlName: string): void {
    let inputVal = event.target.value || '';
    const cleanVal = inputVal.replace(/[^0-9.]/g, '');
    if (!cleanVal) {
      event.target.value = '';
      this.form.get(controlName)?.setValue(null, { emitEvent: false });
      return;
    }

    const parts = cleanVal.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    const formatted = parts.join('.');

    event.target.value = formatted;

    const numeric = parseFloat(cleanVal) || 0;
    this.form.get(controlName)?.setValue(numeric, { emitEvent: false });
  }

  loadPayments(): void {
    this.loading = true;
    this.financeSvc.getPayments(this.projectId, this.embedded ? { view: 'report' } : undefined).subscribe({
      next: (res: any) => {
        this.payments = res?.data?.payments || res?.data?.rows || res?.data || [];
        this.loading = false;
        this.dataChange.emit(this.payments);
      },
      error: () => { this.loading = false; },
    });
  }

  loadActivities(): void {
    this.loadingActivities = true;
    this.projectSvc.getActivities(this.projectId).subscribe({
      next: (res: any) => {
        const activities = res?.data?.activities || res?.data?.rows || res?.data || [];
        this.activityOptions = activities
          .map((a: any) => ({ value: a.id, label: (a.name || '').toString().trim() }))
          .filter((o: any) => o.value && o.label);
        this.loadingActivities = false;
      },
      error: () => { this.loadingActivities = false; },
    });
  }

  loadJobRates(): void {
    if (this.jobRates.length) return;
    this.loadingJobs = true;
    this.financeSvc.getJobRates().subscribe({
      next: (res: any) => {
        this.jobRates = res?.data?.jobRates || [];
        this.buildJobOptions();
        this.loadingJobs = false;
      },
      error: () => { this.loadingJobs = false; },
    });
  }

  private buildJobOptions(): void {
    const current = this.form?.get('jobRateId')?.value;
    this.jobOptions = this.jobRates
      .filter((j) => j.isActive || j.id === current)
      .map((j) => ({
        value: j.id,
        label: j.title,
        sublabel: `${(+j.unitPrice).toLocaleString()} TZS per ${j.unit}${j.category ? ' · ' + j.category : ''}`,
      }));
  }

  get selectedJob(): any {
    const id = this.form?.get('jobRateId')?.value;
    return this.jobRates.find((j) => j.id === id) || this.selectedPayment?.jobRate || null;
  }

  get isJobMode(): boolean {
    return this.form?.get('payMode')?.value === 'job';
  }

  get jobAmount(): number {
    const q = +this.form?.get('quantity')?.value || 0;
    const r = +this.form?.get('unitRate')?.value || 0;
    return Math.round(q * r * 100) / 100;
  }

  /** Validators zinabadilika kulingana na njia ya malipo (kwa job au kiasi cha moja kwa moja). */
  private applyPayMode(mode: 'job' | 'manual'): void {
    const set = (name: string, validators: any[]) => {
      const c = this.form.get(name);
      c?.setValidators(validators);
      c?.updateValueAndValidity({ emitEvent: false });
    };
    if (mode === 'job') {
      set('jobRateId', [Validators.required]);
      set('quantity', [Validators.required, Validators.min(0.01)]);
      set('unitRate', [Validators.required, Validators.min(0.01)]);
      set('amount', []);
      set('description', []);
    } else {
      set('jobRateId', []);
      set('quantity', []);
      set('unitRate', []);
      set('amount', [Validators.required, Validators.min(1)]);
      set('description', [Validators.required]);
    }
  }

  private wireJobForm(): void {
    this.applyPayMode(this.form.get('payMode')?.value);
    this.form.get('payMode')?.valueChanges.subscribe((m) => this.applyPayMode(m));
    this.form.get('jobRateId')?.valueChanges.subscribe((id) => {
      const job = this.jobRates.find((j) => j.id === id);
      if (job) this.form.get('unitRate')?.setValue(+job.unitPrice);
    });
  }

  openHistory(p: any): void {
    const id = p?.paidTo?.id || p?.paidToId;
    if (id) this.historyTechnicianId = id;
  }

  loadTechnicians(): void {
    this.loadingTechnicians = true;
    this.techSvc.getProjectTechnicians(this.projectId).subscribe({
      next: (res: any) => {
        const assignments = res?.data?.assignments || res?.data?.technicians || [];
        this.technicianOptions = assignments
          .map((a: any) => {
            const tech = a.technician || a;
            const parts = [(tech.name || '').toString().trim()].filter(Boolean);
            if (tech.phone) parts.push(tech.phone);
            return { value: tech.id, label: parts.join(' — ') };
          })
          .filter((o: any) => o.value && o.label);
        this.loadingTechnicians = false;
      },
      error: () => { this.loadingTechnicians = false; },
    });
  }

  getStatusClass(status: string): string {
    const map: Record<string, string> = {
      'Paid': 'status-completed',
      'Pending Approval': 'status-pending',
      'Approved': 'status-completed',
      'Overdue': 'status-overdue',
      'Open': 'status-pending',
    };
    return map[status] || 'status-pending';
  }

  formatCurrency(amount: number): string {
    return (+amount || 0).toLocaleString();
  }

  private today(): string {
    return new Date().toISOString().slice(0, 10);
  }

  // ══════════════════════════════════════════════════════════
  // MODAL
  // ══════════════════════════════════════════════════════════

  openAddModal(): void {
    this.editMode = false;
    this.selectedPayment = null;
    this.form = this.fb.group({
      payMode: ['job'],
      jobRateId: [''],
      quantity: [null],
      unitRate: [null],
      activityId: ['', Validators.required],
      paidTo: ['', Validators.required],
      description: ['', Validators.required],
      amount: [null, [Validators.required, Validators.min(1)]],
      currency: ['TZS', Validators.required],
      date: [this.today(), Validators.required],
    });
    this.wireJobForm();
    this.loadActivities();
    this.loadTechnicians();
    this.loadJobRates();
    this.buildJobOptions();
    this.showModal = true;
  }

  openEditModal(p: any): void {
    this.editMode = true;
    this.selectedPayment = p;
    this.form = this.fb.group({
      payMode: [p.jobRateId ? 'job' : 'manual'],
      jobRateId: [p.jobRateId || ''],
      quantity: [p.quantity != null ? +p.quantity : null],
      unitRate: [p.unitRate != null ? +p.unitRate : null],
      activityId: [p.activityId || '', Validators.required],
      paidTo: [p.paidTo?.id || p.paidTo || '', Validators.required],
      description: [p.description, Validators.required],
      amount: [p.amount, [Validators.required, Validators.min(1)]],
      currency: [p.currency || 'TZS', Validators.required],
      date: [p.date, Validators.required],
    });
    this.wireJobForm();
    // Malipo yaliyokwisha lipwa: kiasi hakibadiliki
    if (p.status === 'Paid') {
      ['payMode', 'jobRateId', 'quantity', 'unitRate', 'amount'].forEach((c) => this.form.get(c)?.disable({ emitEvent: false }));
    }
    this.loadActivities();
    this.loadTechnicians();
    this.loadJobRates();
    this.buildJobOptions();
    this.showModal = true;
  }

  closeModal(): void {
    this.showModal = false;
  }

  async onSubmit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { payMode, ...rest } = this.form.getRawValue();
    const val: any = { ...rest };
    if (payMode === 'job') {
      // amount inakokotolewa (backend inakokotoa tena: quantity × unitRate)
      val.amount = this.jobAmount;
    } else {
      val.jobRateId = null;
      val.quantity = null;
      val.unitRate = null;
    }

    // Linganisha na budget (activity + project) — Confirm au Reject
    const amountChanged = !this.editMode || +val.amount !== +this.selectedPayment?.amount || val.activityId !== this.selectedPayment?.activityId;
    if (amountChanged) {
      const payee = this.technicianOptions.find((o) => o.value === val.paidTo)?.label;
      const ok = await this.spendingGuard.confirm(
        this.projectId,
        { activityId: val.activityId, amount: +val.amount, excludePaymentId: this.editMode ? this.selectedPayment?.id : undefined },
        { label: 'Technician payment', payee, action: 'save' },
      );
      if (!ok) return;
    }
    this.saving = true;

    const call = this.editMode && this.selectedPayment
      ? this.financeSvc.updatePayment(this.projectId, this.selectedPayment.id, val)
      : this.financeSvc.createPayment(this.projectId, val);

    call.subscribe({
      next: (res: any) => {
        this.saving = false;
        this.showModal = false;
        this.loadPayments();
        Swal.fire({
          icon: 'success',
          title: res?.message || (this.editMode ? 'Payment updated!' : 'Payment recorded!'),
          timer: 1800,
          showConfirmButton: false,
        });
      },
      error: (err: any) => {
        this.saving = false;
        Swal.fire('Error', err?.error?.message || 'Failed to save payment.', 'error');
      },
    });
  }

  deletePayment(p: any): void {
    Swal.fire({
      title: 'Delete Payment?',
      text: `Delete this payment of ${this.formatCurrency(p.amount)} TZS?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      confirmButtonText: 'Yes, delete!',
    }).then((r) => {
      if (!r.isConfirmed) return;
      this.financeSvc.deletePayment(this.projectId, p.id).subscribe({
        next: () => {
          this.loadPayments();
          Swal.fire({ icon: 'success', title: 'Deleted!', timer: 1200, showConfirmButton: false });
        },
        error: (err: any) => Swal.fire('Error', err?.error?.message || 'Failed.', 'error'),
      });
    });
  }

  openFingerprint(p: any, mode: FingerprintMode): void {
    this.fingerprintTarget = { payment: p, mode };
  }

  // ── Workflow (buttons come from the API's `myActions`) ─────────────────
  act(p: any, action: string): boolean {
    return Array.isArray(p?.myActions) && p.myActions.includes(action);
  }
  isMyTurn(p: any): boolean {
    return this.act(p, 'approve') || this.act(p, 'pay');
  }
  get myTurnCount(): number {
    return this.payments.filter((p) => this.isMyTurn(p)).length;
  }
  get shownPayments(): any[] {
    return this.myTurnOnly ? this.payments.filter((p) => this.isMyTurn(p)) : this.payments;
  }

  approvePayment(p: any): void {
    Swal.fire({
      title: 'Approve payment?',
      html: `<b>${p.description || ''}</b><br>${this.formatCurrency(p.amount)} TZS${p.paidTo?.name ? ' → ' + p.paidTo.name : ''}`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Approve',
      confirmButtonColor: '#16a34a',
    }).then((r) => {
      if (!r.isConfirmed) return;
      this.financeSvc.approvePayment(this.projectId, p.id).subscribe({
        next: (res: any) => {
          this.loadPayments();
          // more approval levels to go (Workflow Settings) → not approved yet
          if (res?.data?.approvalProgress) { Swal.fire({ icon: 'info', title: 'Approval recorded', text: res.message, timer: 2600, showConfirmButton: false }); return; }
          Swal.fire({ icon: 'success', title: 'Payment approved', text: 'It can now be paid.', timer: 1600, showConfirmButton: false });
        },
        error: (err: any) => Swal.fire('Not allowed', err?.error?.message || 'Failed to approve.', 'error'),
      });
    });
  }

  // A payment to a person is only marked Paid through the recipient's
  // fingerprint (the backend rejects status "Paid" otherwise).
  async markAsPaid(p: any): Promise<void> {
    if (!p.paidToId && !p.paidTo) {
      Swal.fire({
        icon: 'warning',
        title: 'No recipient',
        text: 'This payment has no "Paid To" technician. Set who is being paid, then pay with their fingerprint.',
        showCancelButton: true,
        confirmButtonText: 'Set recipient',
      }).then((r) => {
        if (r.isConfirmed) this.openEditModal(p);
      });
      return;
    }
    // Kabla ya kulipa: onyesha hali ya budget, kisha Confirm (endelea na fingerprint) au Reject
    const ok = await this.spendingGuard.confirm(
      this.projectId,
      { activityId: p.activityId, amount: +p.amount, excludePaymentId: p.id },
      { label: 'Technician payment', payee: p.paidTo?.name, action: 'pay' },
    );
    if (!ok) return;
    this.openFingerprint(p, 'pay');
  }
}
