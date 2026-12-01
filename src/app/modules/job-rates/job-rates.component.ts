import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { FinanceService, UnitService } from '../../core/services/domain.services';
import { AuthService } from '../../core/services/auth.service';
import { SearchableSelectComponent, SelectOption } from '../../shared/components/searchable-select/searchable-select.component';
import Swal from 'sweetalert2';

/**
 * Job Rates — orodha ya kazi za ujenzi (general, kwa projects zote):
 * title + unit of measure + unit price. Inatumika kumlipa fundi: chagua job,
 * weka kiasi alichofanya (mfano tofali 1,200) na system inakokotoa malipo.
 */
@Component({
  selector: 'app-job-rates',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, SearchableSelectComponent],
  templateUrl: './job-rates.component.html',
  styleUrls: ['./job-rates.component.css'],
})
export class JobRatesComponent implements OnInit {
  jobRates: any[] = [];
  loading = false;
  search = '';
  categoryFilter = '';

  showModal = false;
  editItem: any = null;
  form!: FormGroup;
  saving = false;

  unitOptions: SelectOption[] = [];

  constructor(
    private fb: FormBuilder,
    private financeSvc: FinanceService,
    private unitSvc: UnitService,
    public auth: AuthService,
  ) {}

  ngOnInit(): void {
    this.load();
    this.unitSvc.getAll().subscribe({
      next: (res: any) => {
        const units = res?.data?.units || res?.data || [];
        this.unitOptions = units.map((u: any) => ({
          value: u.id,
          label: u.name,
          sublabel: u.abbreviation || '',
        }));
      },
    });
  }

  load(): void {
    this.loading = true;
    this.financeSvc.getJobRates().subscribe({
      next: (res: any) => {
        this.jobRates = res?.data?.jobRates || [];
        this.loading = false;
      },
      error: () => (this.loading = false),
    });
  }

  get categories(): string[] {
    return Array.from(new Set(this.jobRates.map((j) => j.category).filter(Boolean))).sort();
  }

  get filtered(): any[] {
    const t = this.search.trim().toLowerCase();
    return this.jobRates.filter((j) => {
      if (this.categoryFilter && j.category !== this.categoryFilter) return false;
      if (!t) return true;
      return `${j.title} ${j.code || ''} ${j.category || ''} ${j.unit}`.toLowerCase().includes(t);
    });
  }

  // ── Pagination (client-side: the full list is also used by the payment forms) ──
  currentPage = 1;
  pageSize = 15;
  readonly pageSizes = [15, 30, 50, 100];

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.filtered.length / this.pageSize));
  }
  /** current page, kept in range when filtering/deleting shrinks the list */
  get page(): number {
    return Math.min(Math.max(1, this.currentPage), this.totalPages);
  }
  get pageStart(): number {
    return (this.page - 1) * this.pageSize;
  }
  get pageEnd(): number {
    return Math.min(this.pageStart + this.pageSize, this.filtered.length);
  }
  get paged(): any[] {
    return this.filtered.slice(this.pageStart, this.pageEnd);
  }
  /** 1 … 4 5 [6] 7 8 … 20  (-1 = gap) */
  get pageNumbers(): number[] {
    const n = this.totalPages, c = this.page;
    if (n <= 7) return Array.from({ length: n }, (_, i) => i + 1);
    const out: number[] = [1];
    const from = Math.max(2, c - 2), to = Math.min(n - 1, c + 2);
    if (from > 2) out.push(-1);
    for (let p = from; p <= to; p++) out.push(p);
    if (to < n - 1) out.push(-1);
    out.push(n);
    return out;
  }
  goTo(p: number): void {
    if (p >= 1 && p <= this.totalPages) this.currentPage = p;
  }

  get activeCount(): number {
    return this.jobRates.filter((j) => j.isActive).length;
  }

  get canCreate() { return this.auth.hasPermission('finance:create'); }
  get canUpdate() { return this.auth.hasPermission('finance:update'); }
  get canDelete() { return this.auth.hasPermission('finance:delete'); }

  fmt(n: number): string {
    return (+n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
  }

  openAdd(): void {
    this.editItem = null;
    this.form = this.fb.group({
      title: ['', Validators.required],
      code: [''],
      category: [''],
      unitId: ['', Validators.required],
      unitPrice: [null, [Validators.required, Validators.min(1)]],
      description: [''],
      isActive: [true],
    });
    this.showModal = true;
  }

  openEdit(j: any): void {
    this.editItem = j;
    this.form = this.fb.group({
      title: [j.title, Validators.required],
      code: [j.code || ''],
      category: [j.category || ''],
      unitId: [j.unitId || '', Validators.required],
      unitPrice: [+j.unitPrice, [Validators.required, Validators.min(1)]],
      description: [j.description || ''],
      isActive: [!!j.isActive],
    });
    // Job ya zamani inaweza kuwa na unit kama maandishi tu (bila unitId)
    if (!j.unitId) this.form.get('unitId')?.clearValidators();
    this.showModal = true;
  }

  closeModal(): void {
    this.showModal = false;
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving = true;
    const val = { ...this.form.value };
    if (!val.unitId && this.editItem) {
      delete val.unitId;
    }
    const call = this.editItem
      ? this.financeSvc.updateJobRate(this.editItem.id, val)
      : this.financeSvc.createJobRate(val);
    call.subscribe({
      next: (res: any) => {
        this.saving = false;
        this.showModal = false;
        this.load();
        Swal.fire({ icon: 'success', title: res?.message || 'Saved!', timer: 1400, showConfirmButton: false });
      },
      error: (err: any) => {
        this.saving = false;
        Swal.fire('Error', err?.error?.message || 'Failed to save job.', 'error');
      },
    });
  }

  toggleActive(j: any): void {
    this.financeSvc.updateJobRate(j.id, { isActive: !j.isActive }).subscribe({
      next: () => this.load(),
      error: (err: any) => Swal.fire('Error', err?.error?.message || 'Failed.', 'error'),
    });
  }

  remove(j: any): void {
    Swal.fire({
      title: 'Delete job?',
      text: `Delete "${j.title}"?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      confirmButtonText: 'Yes, delete',
    }).then((r) => {
      if (!r.isConfirmed) return;
      this.financeSvc.deleteJobRate(j.id).subscribe({
        next: () => {
          this.load();
          Swal.fire({ icon: 'success', title: 'Deleted!', timer: 1200, showConfirmButton: false });
        },
        error: (err: any) => Swal.fire('Error', err?.error?.message || 'Failed.', 'error'),
      });
    });
  }
}
