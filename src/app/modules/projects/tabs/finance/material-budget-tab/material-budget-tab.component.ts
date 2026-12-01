import { MaterialTransactionsComponent } from '../../../../../shared/components/material-transactions/material-transactions.component';
import {
  Component,
  Input,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  ViewChild,
  ElementRef,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Chart, registerables } from 'chart.js';
import Swal from 'sweetalert2';
import { FinanceService, ProductService } from '../../../../../core/services/domain.services';
import { AuthService } from '../../../../../core/services/auth.service';
import { CopyPlanDialogComponent } from '../../../../../shared/components/copy-plan-dialog/copy-plan-dialog.component';
import {
  SearchableSelectComponent,
  SelectOption,
} from '../../../../../shared/components/searchable-select/searchable-select.component';

Chart.register(...registerables);

/**
 * Material Budget ya project: kila material + quantity + current unit price + total.
 * "Used" inakokotolewa na backend kutoka LPO zisizo cancelled.
 * Alert inaonekana matumizi yakifika 75% ya budget (na zaidi ya 100% = exceeded).
 */
@Component({
  selector: 'app-material-budget-tab',
  standalone: true,
  imports: [CopyPlanDialogComponent, CommonModule, FormsModule, ReactiveFormsModule, SearchableSelectComponent, MaterialTransactionsComponent],
  templateUrl: './material-budget-tab.component.html',
  styleUrls: ['./material-budget-tab.component.css'],
})
export class MaterialBudgetTabComponent implements OnChanges, OnDestroy {
  /** "Copy from another project" dialog */
  showCopy = false;
  @Input() projectId!: string;

  @ViewChild('chartCanvas') set chartCanvas(el: ElementRef<HTMLCanvasElement> | undefined) {
    // The query setter can run on every change detection; re-creating the
    // chart each time starts a new Chart.js animation → new change detection
    // → setter again (an endless loop). Only render when the canvas changes.
    const next = el?.nativeElement;
    if (next === this.canvasEl) return;
    this.canvasEl = next;
    this.renderChart();
  }
  private canvasEl?: HTMLCanvasElement;
  private chart?: Chart;

  loading = false;
  items: any[] = [];
  outOfBudget: any[] = [];
  summary: any = { totalBudget: 0, totalUsed: 0, balance: 0, pct: 0, level: 'ok', warningPct: 75 };

  search = '';
  levelFilter = '';

  // Pagination ya jedwali
  page = 1;
  pageSize = 25;
  readonly pageSizes = [10, 25, 50, 100];

  // Graph: materials chache tu ndizo zinaonyeshwa ili isomeke
  chartMode: 'used' | 'budget' | 'flagged' = 'used';
  readonly chartLimit = 15;

  // Modal
  showModal = false;
  /** material whose transactions panel is open */
  txProductId: string | null = null;
  editItem: any = null;
  form!: FormGroup;
  saving = false;
  products: any[] = [];
  productOptions: SelectOption[] = [];

  constructor(
    private fb: FormBuilder,
    private financeSvc: FinanceService,
    private productSvc: ProductService,
    public auth: AuthService,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['projectId'] && this.projectId) this.load();
  }

  ngOnDestroy(): void {
    this.chart?.destroy();
  }

  openTransactions(i: any): void {
    this.txProductId = i?.productId || i?.product?.id || null;
  }

  get canEdit(): boolean {
    return this.auth.hasPermission('budget:update');
  }

  load(): void {
    this.loading = true;
    this.financeSvc.getMaterialBudget(this.projectId).subscribe({
      next: (res: any) => {
        const d = res?.data || {};
        this.items = d.items || [];
        this.outOfBudget = d.outOfBudget || [];
        this.summary = d.summary || this.summary;
        // Kama hakuna kilichotumika bado, graph ianze na budget kubwa zaidi
        if (this.chartMode === 'used' && !this.items.some((i) => i.usedAmount > 0)) this.chartMode = 'budget';
        this.clampPage();
        this.loading = false;
        setTimeout(() => this.renderChart());
      },
      error: () => (this.loading = false),
    });
  }

  get flagged(): any[] {
    return this.items
      .filter((i) => i.level !== 'ok')
      .sort((a, b) => Math.max(b.pct, b.qtyPct) - Math.max(a.pct, a.qtyPct));
  }

  get filteredItems(): any[] {
    const t = this.search.trim().toLowerCase();
    return this.items.filter((i) => {
      if (this.levelFilter && i.level !== this.levelFilter) return false;
      if (!t) return true;
      return `${i.product?.name} ${i.product?.code}`.toLowerCase().includes(t);
    });
  }

  // ── Pagination ────────────────────────────────────────────
  get totalPages(): number {
    return Math.max(1, Math.ceil(this.filteredItems.length / this.pageSize));
  }

  get pagedItems(): any[] {
    const start = (this.page - 1) * this.pageSize;
    return this.filteredItems.slice(start, start + this.pageSize);
  }

  get pageStart(): number {
    return this.filteredItems.length ? (this.page - 1) * this.pageSize + 1 : 0;
  }

  get pageEnd(): number {
    return Math.min(this.page * this.pageSize, this.filteredItems.length);
  }

  /** Namba za kurasa zinazoonyeshwa (na "…" katikati kurasa zikiwa nyingi). */
  get pageNumbers(): (number | '…')[] {
    const total = this.totalPages;
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const set = new Set([1, 2, total - 1, total, this.page - 1, this.page, this.page + 1]);
    const nums = [...set].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
    const out: (number | '…')[] = [];
    nums.forEach((n, i) => {
      if (i && n - nums[i - 1] > 1) out.push('…');
      out.push(n);
    });
    return out;
  }

  goTo(p: number | '…'): void {
    if (p === '…') return;
    this.page = Math.min(Math.max(1, p), this.totalPages);
  }

  onFilterChange(): void {
    this.page = 1;
  }

  private clampPage(): void {
    if (this.page > this.totalPages) this.page = this.totalPages;
  }

  rowNumber(n: number): number {
    return (this.page - 1) * this.pageSize + n + 1;
  }

  // ── Graph data ────────────────────────────────────────────
  get chartItems(): any[] {
    const list = [...this.items];
    if (this.chartMode === 'flagged') {
      return list.filter((i) => i.level !== 'ok').sort((a, b) => this.usedPct(b) - this.usedPct(a)).slice(0, this.chartLimit);
    }
    if (this.chartMode === 'used') {
      return list.filter((i) => i.usedAmount > 0).sort((a, b) => b.usedAmount - a.usedAmount).slice(0, this.chartLimit);
    }
    return list.sort((a, b) => b.budgetAmount - a.budgetAmount).slice(0, this.chartLimit);
  }

  get chartHeight(): number {
    return Math.max(160, this.chartItems.length * 30 + 50);
  }

  setChartMode(m: 'used' | 'budget' | 'flagged'): void {
    this.chartMode = m;
    setTimeout(() => this.renderChart());
  }

  fmt(n: number): string {
    return (+n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
  }

  usedPct(i: any): number {
    return Math.max(i.pct || 0, i.qtyPct || 0);
  }

  barColor(level: string): string {
    return level === 'exceeded' ? '#ef4444' : level === 'warning' ? '#f59e0b' : '#22c55e';
  }

  levelLabel(level: string): string {
    return level === 'exceeded' ? 'Over budget' : level === 'warning' ? 'Warning' : 'OK';
  }

  // ── Chart: Budget vs Actual used ───────────────────────────
  private renderChart(): void {
    if (!this.canvasEl) return;
    this.chart?.destroy();
    const items = this.chartItems;
    if (!items.length) return;

    const labels = items.map((i) => {
      const name: string = i.product?.name || 'Material';
      return name.length > 34 ? name.slice(0, 33) + '…' : name;
    });
    this.chart = new Chart(this.canvasEl, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Budget',
            data: items.map((i) => i.budgetAmount),
            backgroundColor: '#bfdbfe',
            borderRadius: 4,
            barPercentage: 0.9,
            categoryPercentage: 0.75,
          },
          {
            label: 'Actual used',
            data: items.map((i) => i.usedAmount),
            backgroundColor: items.map((i) => this.barColor(i.level)),
            borderRadius: 4,
            barPercentage: 0.9,
            categoryPercentage: 0.75,
          },
        ],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'top' },
          tooltip: {
            callbacks: {
              title: (ctx) => items[ctx[0].dataIndex]?.product?.name || '',
              label: (ctx) => {
                const it = items[ctx.dataIndex];
                const base = `${ctx.dataset.label}: ${this.fmt(ctx.parsed.x as number)} TZS`;
                return ctx.datasetIndex === 1 ? `${base} (${this.fmt(this.usedPct(it))}%)` : base;
              },
            },
          },
        },
        scales: {
          x: { beginAtZero: true, ticks: { callback: (v) => this.shortNum(+v) } },
          y: { ticks: { autoSkip: false, font: { size: 11 } } },
        },
      },
    });
  }

  private shortNum(v: number): string {
    if (v >= 1_000_000) return (v / 1_000_000).toFixed(1) + 'M';
    if (v >= 1_000) return (v / 1_000).toFixed(0) + 'K';
    return String(v);
  }

  // ── Modal ──────────────────────────────────────────────────
  private loadProducts(): void {
    if (this.products.length) return;
    this.productSvc.getAll().subscribe({
      next: (res: any) => {
        this.products = res?.data?.products || [];
        this.productOptions = this.products.map((p) => ({
          value: p.id,
          label: p.name,
          sublabel: `${p.code || ''} ${p.uom ? '— ' + p.uom.name : ''}`.trim(),
        }));
      },
    });
  }

  openAdd(): void {
    this.editItem = null;
    this.form = this.fb.group({
      productId: ['', Validators.required],
      quantity: [null, [Validators.required, Validators.min(0.01)]],
      unitPrice: [null, [Validators.required, Validators.min(0)]],
      unit: [''],
      notes: [''],
    });
    this.form.get('productId')?.valueChanges.subscribe((id) => {
      const p = this.products.find((x) => x.id === id);
      if (!p) return;
      if (!this.form.get('unitPrice')?.value && p.unitPrice) this.form.get('unitPrice')?.setValue(+p.unitPrice);
      this.form.get('unit')?.setValue(p.uom?.name || p.purchaseUnit || '');
    });
    this.loadProducts();
    this.showModal = true;
  }

  openEdit(i: any): void {
    this.editItem = i;
    this.form = this.fb.group({
      productId: [{ value: i.productId, disabled: true }, Validators.required],
      quantity: [i.quantity, [Validators.required, Validators.min(0.01)]],
      unitPrice: [i.unitPrice, [Validators.required, Validators.min(0)]],
      unit: [i.unit || ''],
      notes: [i.notes || ''],
    });
    this.loadProducts();
    this.showModal = true;
  }

  closeModal(): void {
    this.showModal = false;
  }

  get formTotal(): number {
    if (!this.form) return 0;
    return (+this.form.get('quantity')?.value || 0) * (+this.form.get('unitPrice')?.value || 0);
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving = true;
    const val = this.form.getRawValue();
    const call = this.editItem
      ? this.financeSvc.updateMaterialBudget(this.projectId, this.editItem.id, val)
      : this.financeSvc.saveMaterialBudget(this.projectId, val);
    call.subscribe({
      next: (res: any) => {
        this.saving = false;
        this.showModal = false;
        this.load();
        Swal.fire({ icon: 'success', title: res?.message || 'Saved!', timer: 1400, showConfirmButton: false });
      },
      error: (err: any) => {
        this.saving = false;
        Swal.fire('Error', err?.error?.message || 'Failed to save.', 'error');
      },
    });
  }

  remove(i: any): void {
    Swal.fire({
      title: 'Remove material?',
      text: `Remove "${i.product?.name}" from the material budget?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      confirmButtonText: 'Yes, remove',
    }).then((r) => {
      if (!r.isConfirmed) return;
      this.financeSvc.deleteMaterialBudget(this.projectId, i.id).subscribe({
        next: () => {
          this.load();
          Swal.fire({ icon: 'success', title: 'Removed!', timer: 1200, showConfirmButton: false });
        },
        error: (err: any) => Swal.fire('Error', err?.error?.message || 'Failed.', 'error'),
      });
    });
  }
}
