import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import Swal from 'sweetalert2';
import { FinanceService, SupplierService, TechnicianService } from '../../../../../core/services/domain.services';
import { AuthService } from '../../../../../core/services/auth.service';
import { ApprovalProgressComponent } from '../../../../../shared/components/approval-progress/approval-progress.component';
import { SearchableSelectComponent, SelectOption } from '../../../../../shared/components/searchable-select/searchable-select.component';

type ItemType = 'technician' | 'supplier' | 'expense';

interface DraftItem {
  type: ItemType;
  technicianId: string | null;
  jobRateId: string | null;
  quantity: number | null;
  unitRate: number | null;
  supplierId: string | null;
  invoiceId: string | null;
  reference: string;
  categoryId: string | null;
  description: string;
  amount: number | null;
}

/**
 * Maombi ya ruhusa ya kutumia Site Fund.
 * Storekeeper akipokea fedha, anaorodhesha matumizi anayokusudia (mafundi + kazi,
 * invoices za suppliers, au matumizi mengine) na kuomba idhini kabla ya kutumia.
 */
@Component({
  selector: 'app-site-fund-requests',
  standalone: true,
  imports: [ApprovalProgressComponent, CommonModule, FormsModule, SearchableSelectComponent],
  templateUrl: './site-fund-requests.component.html',
  styles: [`
    .sfr-authz { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:8px; }
    .sfr-authz > div { background:#f8fafc; border:1px solid #eef2f7; border-radius:10px; padding:8px 12px; display:flex; flex-direction:column; }
    .sfr-authz span { font-size:11px; color:#64748b; text-transform:uppercase; letter-spacing:.03em; }
    .sfr-authz b { font-size:15px; }
    .sfr-item { border:1px solid #e5e7eb; border-radius:12px; padding:12px 14px; margin-bottom:10px; background:#fcfdff; }
    .sfr-num { width:24px; height:24px; border-radius:50%; background:#1a56db; color:#fff; font-size:12px; display:inline-flex; align-items:center; justify-content:center; font-weight:600; }
    .btn-xs { padding:2px 7px; font-size:12px; }
  `],
})
export class SiteFundRequestsComponent implements OnChanges {
  @Input() projectId!: string;
  /** ProjectStorekeeper assignments ({ userId, user }) */
  @Input() storekeepers: any[] = [];
  /** '' = storekeepers wote */
  @Input() storekeeperUserId = '';
  @Output() changed = new EventEmitter<void>();

  requests: any[] = [];
  counts: any = { Pending: 0, Approved: 0, Rejected: 0 };
  statusFilter = '';
  loading = false;

  /** Hali ya ruhusa ya storekeeper aliyechaguliwa (au mimi kama ni storekeeper) */
  authz: any = null;

  // Fomu ya ombi jipya
  showForm = false;
  saving = false;
  formSk = '';
  formAuthz: any = null;
  purpose = '';
  neededBy = '';
  notes = '';
  items: DraftItem[] = [];

  // Data za kuchagua
  technicianOptions: SelectOption[] = [];
  jobOptions: SelectOption[] = [];
  supplierOptions: SelectOption[] = [];
  categoryOptions: SelectOption[] = [];
  private jobs: any[] = [];
  private invoices: any[] = [];
  private lookupsLoaded = false;

  viewing: any = null;
  private openId: string | null = new URLSearchParams(window.location.search).get('open');

  constructor(
    private financeSvc: FinanceService,
    private techSvc: TechnicianService,
    private supplierSvc: SupplierService,
    public auth: AuthService,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if ((changes['projectId'] || changes['storekeeperUserId']) && this.projectId) {
      this.load();
      this.loadAuthz();
    }
  }

  get me(): string {
    return this.auth.currentUser()?.id || '';
  }

  /** Mtumiaji huyu ni storekeeper wa project hii? */
  get iAmStorekeeper(): boolean {
    return this.storekeepers.some((s) => s.userId === this.me && s.isActive !== false);
  }

  get canRequest(): boolean {
    return this.iAmStorekeeper || this.auth.hasPermission('finance:create');
  }

  get canDecide(): boolean {
    return this.auth.hasPermission('finance:approve');
  }

  load(): void {
    this.loading = true;
    const params: any = {};
    if (this.statusFilter) params.status = this.statusFilter;
    if (this.storekeeperUserId) params.storekeeperUserId = this.storekeeperUserId;
    this.financeSvc.listSiteFundRequests(this.projectId, params).subscribe({
      next: (res: any) => {
        this.requests = res?.data?.requests || [];
        if (!this.statusFilter) this.counts = res?.data?.counts || this.counts;
        // ?open=<id> — a link from My Approvals opens that request (once)
        const open = this.openId;
        if (open) { this.openId = null; this.viewing = this.requests.find((x: any) => x.id === open) || null; }
        this.loading = false;
      },
      error: () => {
        this.requests = [];
        this.loading = false;
      },
    });
  }

  loadAuthz(): void {
    const sk = this.storekeeperUserId || (this.iAmStorekeeper ? this.me : '');
    if (!sk) {
      this.authz = null;
      return;
    }
    this.financeSvc.getSiteFundAuthorization(this.projectId, { storekeeperUserId: sk }).subscribe({
      next: (res: any) => (this.authz = res?.data?.authorization || null),
      error: () => (this.authz = null),
    });
  }

  setFilter(s: string): void {
    this.statusFilter = s;
    this.load();
  }

  // ══════════════════════════════════════════════════════════
  // OMBI JIPYA
  // ══════════════════════════════════════════════════════════

  openForm(): void {
    this.formSk = this.iAmStorekeeper && !this.storekeeperUserId ? this.me : this.storekeeperUserId || (this.iAmStorekeeper ? this.me : '');
    this.purpose = '';
    this.neededBy = '';
    this.notes = '';
    this.items = [this.newItem('technician')];
    this.formAuthz = null;
    this.loadFormAuthz();
    this.loadLookups();
    this.showForm = true;
  }

  closeForm(): void {
    this.showForm = false;
  }

  /** Finance anaweza kuchagua storekeeper; storekeeper anajiombea mwenyewe */
  get canPickStorekeeper(): boolean {
    return this.auth.hasPermission('finance:create');
  }

  loadFormAuthz(): void {
    this.formAuthz = null;
    if (!this.formSk) return;
    this.financeSvc.getSiteFundAuthorization(this.projectId, { storekeeperUserId: this.formSk }).subscribe({
      next: (res: any) => (this.formAuthz = res?.data?.authorization || null),
    });
  }

  private loadLookups(): void {
    if (this.lookupsLoaded) return;
    this.lookupsLoaded = true;
    this.techSvc.getProjectTechnicians(this.projectId).subscribe({
      next: (res: any) => {
        const list = res?.data?.assignments || res?.data?.technicians || [];
        this.technicianOptions = list
          .map((a: any) => a.technician || a)
          .filter((t: any) => t?.id)
          .map((t: any) => ({ value: t.id, label: t.name, sublabel: t.phone || '' }));
      },
    });
    this.financeSvc.getJobRates({ active: true }).subscribe({
      next: (res: any) => {
        this.jobs = res?.data?.jobRates || [];
        this.jobOptions = this.jobs.map((j: any) => ({
          value: j.id,
          label: j.title,
          sublabel: `${(+j.unitPrice).toLocaleString()} TZS / ${j.unit}${j.category ? ' · ' + j.category : ''}`,
        }));
      },
    });
    this.supplierSvc.getAll().subscribe({
      next: (res: any) => {
        const list = res?.data?.suppliers || res?.data?.rows || res?.data || [];
        this.supplierOptions = list.map((s: any) => ({ value: s.id, label: s.name }));
      },
    });
    // approved invoices that still owe money — not limited to my invoice-workflow steps
    this.financeSvc.getInvoices(this.projectId, { payable: '1' }).subscribe({
      next: (res: any) => {
        const list = res?.data?.invoices || res?.data?.rows || res?.data || [];
        // Invoices zinazoweza kulipwa: zimeidhinishwa na zina deni
        this.invoices = list.filter((i: any) => ['Approved', 'Partially Paid', 'Overdue'].includes(i.status) && this.invBalance(i) > 0);
      },
    });
    this.financeSvc.getExpenseCategories().subscribe({
      next: (res: any) => {
        const list = res?.data?.categories || res?.data?.rows || res?.data || [];
        this.categoryOptions = list.filter((c: any) => c.isActive !== false).map((c: any) => ({ value: c.id, label: c.name }));
      },
    });
  }

  private invBalance(i: any): number {
    return +(i.balance ?? (+i.amount - (+i.paidAmount || 0))) || 0;
  }

  invoiceOptionsFor(it: DraftItem): SelectOption[] {
    return this.invoices
      .filter((i) => !it.supplierId || i.supplierId === it.supplierId)
      .map((i) => ({
        value: i.id,
        label: i.invoiceNo,
        sublabel: `Balance ${this.invBalance(i).toLocaleString()} TZS · ${i.description || ''}`,
      }));
  }

  newItem(type: ItemType): DraftItem {
    return {
      type,
      technicianId: null,
      jobRateId: null,
      quantity: null,
      unitRate: null,
      supplierId: null,
      invoiceId: null,
      reference: '',
      categoryId: null,
      description: '',
      amount: null,
    };
  }

  addItem(type: ItemType): void {
    this.items.push(this.newItem(type));
  }

  removeItem(i: number): void {
    this.items.splice(i, 1);
  }

  changeType(it: DraftItem, type: ItemType): void {
    Object.assign(it, this.newItem(type));
  }

  onJobChange(it: DraftItem): void {
    const job = this.jobs.find((j) => j.id === it.jobRateId);
    it.unitRate = job ? +job.unitPrice : null;
    this.recalc(it);
  }

  onSupplierChange(it: DraftItem): void {
    if (it.invoiceId && !this.invoiceOptionsFor(it).some((o) => o.value === it.invoiceId)) it.invoiceId = null;
  }

  onInvoiceChange(it: DraftItem): void {
    const inv = this.invoices.find((i) => i.id === it.invoiceId);
    if (inv) {
      it.supplierId = inv.supplierId || it.supplierId;
      it.amount = this.invBalance(inv);
    }
  }

  recalc(it: DraftItem): void {
    if (it.type === 'technician' && it.jobRateId) {
      it.amount = Math.round((+it.quantity! || 0) * (+it.unitRate! || 0) * 100) / 100 || null;
    }
  }

  jobUnit(it: DraftItem): string {
    return this.jobs.find((j) => j.id === it.jobRateId)?.unit || '';
  }

  invoiceBalance(it: DraftItem): number | null {
    const inv = this.invoices.find((i) => i.id === it.invoiceId);
    return inv ? this.invBalance(inv) : null;
  }

  get total(): number {
    return Math.round(this.items.reduce((s, it) => s + (+it.amount! || 0), 0) * 100) / 100;
  }

  get overAvailable(): boolean {
    return !!this.formAuthz && this.total > this.formAuthz.available + 0.01;
  }

  private itemError(it: DraftItem, n: number): string | null {
    if (it.type === 'technician') {
      if (!it.technicianId) return `Item ${n}: choose the technician`;
      if (it.jobRateId && !(+it.quantity! > 0)) return `Item ${n}: enter the quantity of work`;
    } else if (it.type === 'supplier') {
      if (!it.supplierId && !it.invoiceId) return `Item ${n}: choose the supplier`;
      const bal = this.invoiceBalance(it);
      if (bal !== null && +it.amount! > bal + 0.01) return `Item ${n}: amount exceeds the invoice balance (${bal.toLocaleString()})`;
    } else if (!it.description.trim() && !it.categoryId) {
      return `Item ${n}: describe the expense`;
    }
    if (!(+it.amount! > 0)) return `Item ${n}: enter a valid amount`;
    return null;
  }

  submit(): void {
    if (!this.formSk) return void Swal.fire('Storekeeper', 'Choose the storekeeper this request is for.', 'warning');
    if (!this.purpose.trim()) return void Swal.fire('Purpose', 'Describe what this money will be used for.', 'warning');
    if (!this.items.length) return void Swal.fire('Items', 'Add at least one item.', 'warning');
    for (const [i, it] of this.items.entries()) {
      const e = this.itemError(it, i + 1);
      if (e) return void Swal.fire('Check the items', e, 'warning');
    }
    if (this.overAvailable) {
      return void Swal.fire(
        'Not enough site fund',
        `You are requesting ${this.money(this.total)} TZS but only ${this.money(this.formAuthz.available)} TZS is available to request.`,
        'warning',
      );
    }
    const payload = {
      storekeeperUserId: this.formSk,
      purpose: this.purpose.trim(),
      neededBy: this.neededBy || null,
      notes: this.notes || null,
      items: this.items.map((it) => ({
        type: it.type,
        technicianId: it.technicianId,
        jobRateId: it.jobRateId,
        quantity: it.quantity,
        unitRate: it.unitRate,
        supplierId: it.supplierId,
        invoiceId: it.invoiceId,
        reference: it.reference,
        categoryId: it.categoryId,
        description: it.description,
        amount: it.amount,
      })),
    };
    this.saving = true;
    this.financeSvc.createSiteFundRequest(this.projectId, payload).subscribe({
      next: (res: any) => {
        this.saving = false;
        this.showForm = false;
        this.reloadAll();
        Swal.fire({ icon: 'success', title: res?.message || 'Request submitted', text: 'Wait for approval before spending this money.', timer: 2600, showConfirmButton: false });
      },
      error: (err: any) => {
        this.saving = false;
        Swal.fire('Error', err?.error?.message || 'Failed to submit request.', 'error');
      },
    });
  }

  // ══════════════════════════════════════════════════════════
  // UAMUZI: approve / reject / cancel
  // ══════════════════════════════════════════════════════════

  isOwn(r: any): boolean {
    return r.requestedById === this.me || r.storekeeperUserId === this.me;
  }

  canCancel(r: any): boolean {
    return r.status === 'Pending' && (this.isOwn(r) || this.auth.hasPermission('finance:create'));
  }

  async approve(r: any): Promise<void> {
    const res = await Swal.fire({
      title: `Approve ${r.requestNo}?`,
      html: `<b>${this.personName(r.storekeeper)}</b> will be allowed to spend <b>${this.money(r.totalAmount)} TZS</b><br><span class="small text-muted">${this.esc(r.purpose)}</span>`,
      input: 'text',
      inputPlaceholder: 'Comment (optional)',
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#16a34a',
      confirmButtonText: 'Approve',
    });
    if (!res.isConfirmed) return;
    this.financeSvc.approveSiteFundRequest(this.projectId, r.id, res.value || '').subscribe({
      next: (x: any) => this.afterDecision(x?.message || 'Approved'),
      error: (err: any) => Swal.fire('Error', err?.error?.message || 'Failed.', 'error'),
    });
  }

  async reject(r: any): Promise<void> {
    const res = await Swal.fire({
      title: `Reject ${r.requestNo}?`,
      html: `${this.money(r.totalAmount)} TZS — ${this.esc(r.purpose)}<br><span class="small text-danger">If the storekeeper spends this money anyway, it will show as unauthorized spending on the dashboard.</span>`,
      input: 'textarea',
      inputPlaceholder: 'Reason for rejection (required)',
      inputValidator: (v) => (!v || !v.trim() ? 'Give a reason' : null),
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#dc2626',
      confirmButtonText: 'Reject',
    });
    if (!res.isConfirmed) return;
    this.financeSvc.rejectSiteFundRequest(this.projectId, r.id, res.value).subscribe({
      next: (x: any) => this.afterDecision(x?.message || 'Rejected'),
      error: (err: any) => Swal.fire('Error', err?.error?.message || 'Failed.', 'error'),
    });
  }

  async cancel(r: any): Promise<void> {
    const res = await Swal.fire({ title: `Cancel ${r.requestNo}?`, icon: 'warning', showCancelButton: true, confirmButtonText: 'Yes, cancel it' });
    if (!res.isConfirmed) return;
    this.financeSvc.cancelSiteFundRequest(this.projectId, r.id).subscribe({
      next: (x: any) => this.afterDecision(x?.message || 'Cancelled'),
      error: (err: any) => Swal.fire('Error', err?.error?.message || 'Failed.', 'error'),
    });
  }

  private afterDecision(msg: string): void {
    this.viewing = null;
    this.reloadAll();
    Swal.fire({ icon: 'success', title: msg, timer: 1600, showConfirmButton: false });
  }

  private reloadAll(): void {
    this.load();
    this.loadAuthz();
    this.changed.emit();
  }

  // ── helpers ──
  money(n: any): string {
    return (+n || 0).toLocaleString();
  }

  personName(u: any): string {
    return u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() : '—';
  }

  fmtDate(d: string): string {
    if (!d) return '—';
    const date = new Date(d);
    return isNaN(date.getTime()) ? d : date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  statusClass(s: string): string {
    return { Pending: 'bg-warning text-dark', Approved: 'bg-success', Rejected: 'bg-danger', Cancelled: 'bg-secondary' }[s] || 'bg-secondary';
  }

  typeLabel(t: string): string {
    return { technician: 'Technician', supplier: 'Supplier', expense: 'Other expense' }[t] || t;
  }

  typeIcon(t: string): string {
    return { technician: 'fa-helmet-safety', supplier: 'fa-truck', expense: 'fa-receipt' }[t] || 'fa-circle';
  }

  itemPayee(it: any): string {
    if (it.type === 'technician') return it.technician?.name || '—';
    if (it.type === 'supplier') return it.supplier?.name || '—';
    return it.category?.name || 'Other';
  }

  private esc(s: string): string {
    return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
  }

  /** workflow step allowed for this user (API `myActions`) */
  act(r: any, action: string): boolean {
    return Array.isArray(r?.myActions) && r.myActions.includes(action);
  }
}
