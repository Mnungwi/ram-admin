import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import Swal from 'sweetalert2';
import { FinanceService, ProjectService } from '../../../../../core/services/domain.services';
import { SearchableSelectComponent } from '../../../../../shared/components/searchable-select/searchable-select.component';
import { AuthService } from '../../../../../core/services/auth.service';
import { SpendingGuardService } from '../../../../../core/services/spending-guard.service';

/**
 * Malipo mengine ya project (Other Payments): vibali, ada za serikali, umeme/maji,
 * consultant fees, pango, bima, bank charges, posho... Yanalipwa kutoka akaunti ya
 * project na kurekodiwa moja kwa moja kama yamelipwa. Ledger inaonyesha jedwali;
 * component hii inapakia data na kutoa fomu (embedded).
 */
@Component({
  selector: 'app-other-payments-tab',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, SearchableSelectComponent],
  templateUrl: './other-payments-tab.component.html',
  styleUrls: ['../expenses-tab/expenses-tab.component.css', './other-payments-tab.component.css'],
})
export class OtherPaymentsTabComponent implements OnChanges {
  @Input() projectId!: string;
  @Input() embedded = false;
  @Output() dataChange = new EventEmitter<any[]>();

  rows: any[] = [];
  loading = false;

  showModal = false;
  editMode = false;
  selected: any = null;
  form!: FormGroup;
  saving = false;

  activityOptions: { value: string; label: string }[] = [];
  categories: string[] = [];
  customCategory = '';
  readonly methods = ['Bank transfer', 'Cheque', 'Cash', 'Mobile money'];

  /** Icon kwa kila category (kwenye fomu) */
  readonly categoryIcons: Record<string, string> = {
    'Permits & government fees': 'fa-landmark',
    'Utilities (power, water, internet)': 'fa-bolt',
    'Professional / consultant fees': 'fa-user-tie',
    'Rent & accommodation': 'fa-house',
    Insurance: 'fa-shield-halved',
    'Bank charges': 'fa-building-columns',
    'Allowances & per diem': 'fa-hand-holding-dollar',
    'Security services': 'fa-user-shield',
    'Equipment hire': 'fa-truck-pickup',
    'Legal fees': 'fa-scale-balanced',
    Refunds: 'fa-rotate-left',
    Other: 'fa-ellipsis',
  };

  constructor(
    private fb: FormBuilder,
    private financeSvc: FinanceService,
    private projectSvc: ProjectService,
    public auth: AuthService,
    private spendingGuard: SpendingGuardService,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['projectId'] && this.projectId) this.load();
  }

  get f() {
    return this.form.controls;
  }

  load(): void {
    this.loading = true;
    this.financeSvc.getOtherPayments(this.projectId).subscribe({
      next: (res: any) => {
        this.rows = res?.data?.otherPayments || [];
        this.loading = false;
        this.dataChange.emit(this.rows);
      },
      error: () => {
        this.loading = false;
        this.dataChange.emit([]);
      },
    });
  }

  private loadLookups(): void {
    this.projectSvc.getActivities(this.projectId).subscribe({
      next: (res: any) => {
        const list = res?.data?.activities || res?.data?.rows || res?.data || [];
        this.activityOptions = list.map((a: any) => ({ value: a.id, label: (a.name || '').toString().trim() })).filter((o: any) => o.value && o.label);
      },
    });
    this.financeSvc.getOtherPaymentCategories().subscribe({
      next: (res: any) => (this.categories = res?.data?.categories || []),
    });
  }

  iconFor(c: string): string {
    return this.categoryIcons[c] || 'fa-tag';
  }

  private today(): string {
    return new Date().toISOString().split('T')[0];
  }

  formatAmountInput(event: any): void {
    const clean = String(event.target.value || '').replace(/[^0-9.]/g, '');
    if (!clean) {
      event.target.value = '';
      this.form.get('amount')?.setValue(null);
      return;
    }
    const parts = clean.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    event.target.value = parts.join('.');
    this.form.get('amount')?.setValue(parseFloat(clean) || 0);
  }

  openAddModal(): void {
    this.editMode = false;
    this.selected = null;
    this.customCategory = '';
    this.form = this.fb.group({
      category: ['', Validators.required],
      payee: ['', Validators.required],
      payeeContact: [''],
      description: ['', Validators.required],
      amount: [null, [Validators.required, Validators.min(1)]],
      date: [this.today(), Validators.required],
      method: ['Bank transfer'],
      reference: [''],
      activityId: [''],
      notes: [''],
    });
    this.loadLookups();
    this.showModal = true;
  }

  openEditModal(p: any): void {
    this.editMode = true;
    this.selected = p;
    this.customCategory = '';
    this.form = this.fb.group({
      category: [p.category, Validators.required],
      payee: [p.payee, Validators.required],
      payeeContact: [p.payeeContact || ''],
      description: [p.description, Validators.required],
      amount: [+p.amount, [Validators.required, Validators.min(1)]],
      date: [p.date, Validators.required],
      method: [p.method || ''],
      reference: [p.reference || ''],
      activityId: [p.activityId || ''],
      notes: [p.notes || ''],
    });
    this.loadLookups();
    this.showModal = true;
  }

  closeModal(): void {
    this.showModal = false;
  }

  pickCategory(c: string): void {
    this.form.patchValue({ category: c });
    this.form.get('category')?.markAsTouched();
  }

  /** "Other" → mtumiaji anaweza kuandika category yake */
  get isOtherCategory(): boolean {
    return this.form?.value.category === 'Other';
  }

  async onSubmit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const val = { ...this.form.value };
    if (val.category === 'Other' && this.customCategory.trim()) val.category = this.customCategory.trim();
    val.activityId = val.activityId || null;

    const changed = !this.editMode || +val.amount !== +this.selected?.amount || val.activityId !== (this.selected?.activityId || null);
    if (changed) {
      const ok = await this.spendingGuard.confirm(
        this.projectId,
        { activityId: val.activityId, amount: +val.amount, excludeOtherPaymentId: this.editMode ? this.selected?.id : undefined },
        { label: `${val.category}: ${val.description}`, payee: val.payee, action: 'save' },
      );
      if (!ok) return;
    }
    this.saving = true;
    const call = this.editMode
      ? this.financeSvc.updateOtherPayment(this.projectId, this.selected.id, val)
      : this.financeSvc.createOtherPayment(this.projectId, val);
    call.subscribe({
      next: (res: any) => {
        this.saving = false;
        this.showModal = false;
        this.load();
        Swal.fire({ icon: 'success', title: res?.message || 'Payment recorded', timer: 1800, showConfirmButton: false });
      },
      error: (err: any) => {
        this.saving = false;
        Swal.fire('Error', err?.error?.message || 'Failed to save the payment.', 'error');
      },
    });
  }

  deletePayment(p: any): void {
    Swal.fire({
      title: `Delete ${p.voucherNo}?`,
      text: `${(+p.amount).toLocaleString()} TZS to ${p.payee} — ${p.description}. Its attachments will be removed too.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      confirmButtonText: 'Yes, delete!',
    }).then((r) => {
      if (!r.isConfirmed) return;
      this.financeSvc.deleteOtherPayment(this.projectId, p.id).subscribe({
        next: () => {
          this.load();
          Swal.fire({ icon: 'success', title: 'Deleted!', timer: 1200, showConfirmButton: false });
        },
        error: (err: any) => Swal.fire('Error', err?.error?.message || 'Failed.', 'error'),
      });
    });
  }
}
