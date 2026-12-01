import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ProjectService, LetterService, FinanceService } from '../../core/services/domain.services';
import Swal from 'sweetalert2';
import { ApiService } from '../../core/services/api.service';
import { EventService, EVENT_TYPE_META } from '../../core/services/event.service';

interface Stat {
  label: string;
  value: string;
  icon: string;
  color: string;
  change: string;
  changeDir: 'up' | 'down';
}


@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit {
  loading = signal(true);
  projects = signal<any[]>([]);

  // Search + pagination for the "Active Projects" table (separate from the
  // stats fetch below, which pulls a larger set just to compute totals).
  searchTerm = '';
  currentPage = 1;
  pageSize = 5;
  totalItems = signal(0);
  totalPages = signal(1);
  private searchDebounce: any = null;

  // Filled from GET /dashboard/summary — cards for sections the user has no
  // permission for are simply not shown (never placeholder numbers).
  stats = signal<Stat[]>([]);
  summaryError = signal(false);
  budgetItems = signal<{ label: string; value: string; pct: number; color: string }[]>([]);
  budgetTotals = signal<{ budget: number; paid: number } | null>(null);
  recentLetters = signal<any[]>([]);
  lowStockItems = signal<{ name: string; qty: number; unit: string; reorder: number; level: string }[]>([]);
  canSeeStore = signal(false);
  canSeeBudget = signal(false);
  /** Matumizi ya site fund yaliyofanyika bila ruhusa */
  siteFundAlerts = signal<{ count: number; total: number; items: any[] } | null>(null);
  pendingSpendRequests = signal(0);
  pendingSpendProjects = signal<{ id: string; name: string; code: string; count: number }[]>([]);
  pendingSpendList = signal<any[]>([]);
  decidingId = signal<string | null>(null);
  /** Maelezo kamili ya ombi (modal ndani ya dashboard) */
  spendDetail = signal<any | null>(null);
  spendDetailAuthz = signal<any | null>(null);
  spendDetailLoading = signal(false);

  /** Muhtasari wote kutoka /dashboard/summary (kwa sehemu mpya za dashboard) */
  sum = signal<any>(null);
  myEvents = signal<any[]>([]);
  readonly typeMeta: Record<string, { label: string; icon: string; color: string; soft: string }> = EVENT_TYPE_META;
  readonly now = new Date();

  private readonly budgetColors = ['#2563eb', '#16a34a', '#f97316', '#9333ea', '#0d9488', '#dc2626'];

  quickActions = [
    {
      label: 'New Letter',
      desc: 'Compose & send a letter',
      route: '/letters/new',
      icon: 'envelope-plus',
      color: 'blue',
      permission: 'letter:create',
    },
    {
      label: 'Receive Items',
      desc: 'Create a Goods Received Note',
      route: '/store/receive',
      icon: 'box-arrow-in-down',
      color: 'green',
      permission: 'store:receive',
    },
    {
      label: 'Issue Items',
      desc: 'Create a Material Issue Note',
      route: '/store/issue',
      icon: 'box-arrow-right',
      color: 'orange',
      permission: 'store:issue',
    },
    {
      label: 'Add Project',
      desc: 'Start a new project',
      route: '/projects',
      icon: 'building-add',
      color: 'purple',
      permission: 'project:create',
    },
    {
      label: 'Manage Users',
      desc: 'Users, roles & permissions',
      route: '/users',
      icon: 'people',
      color: 'teal',
      permission: 'user:view',
    },
  ];

  constructor(
    public auth: AuthService,
    private projectSvc: ProjectService,
    private letterSvc: LetterService,
    private api: ApiService,
    private financeSvc: FinanceService,
    private eventSvc: EventService,
  ) {}

  ngOnInit(): void {
    this.loadSummary();
    this.loadProjectsTable();
    this.loadMyEvents();

    this.letterSvc.getAll({ page: 1, limit: 4 }).subscribe({
      next: (res: any) => {
        const lettersList = res.data?.letters || [];
        this.recentLetters.set(lettersList.map((l: any) => ({
          id: l.id,
          subject: l.subject,
          to: l.recipientName || l.recipient?.name || '—',
          date: new Date(l.letterDate || l.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
          type: l.type || 'outgoing',
          status: (l.status || '').toLowerCase(),
        })));
      },
      error: () => this.recentLetters.set([]),
    });
  }

  loadSummary(): void {
    this.summaryError.set(false);
    this.api.get<any>('/dashboard/summary').subscribe({
      next: (res: any) => this.applySummary(res.data || {}),
      error: () => {
        this.stats.set([]);
        this.summaryError.set(true);
      },
    });
  }

  /** Events zangu (nilizopewa/kualikwa/nilizoandaa) za siku 14 zijazo */
  loadMyEvents(): void {
    const from = new Date(Date.now() - 2 * 3600000);
    const to = new Date(Date.now() + 14 * 86400000);
    this.eventSvc.list({ mine: '1', from: from.toISOString(), to: to.toISOString() }).subscribe({
      next: (res: any) => {
        const list = (res?.data?.events || [])
          .filter((e: any) => !['completed', 'cancelled'].includes(e.status))
          .sort((a: any, b: any) => +new Date(a.startAt) - +new Date(b.startAt));
        this.myEvents.set(list.slice(0, 5));
      },
      error: () => this.myEvents.set([]),
    });
  }

  get greeting(): string {
    const h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  }

  /** Kiasi kifupi: 1.2M, 350K */
  compact(n: any): string {
    const v = +n || 0;
    const a = Math.abs(v);
    if (a >= 1e9) return (v / 1e9).toFixed(2).replace(/\.?0+$/, '') + 'B';
    if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e8 ? 0 : 1).replace(/\.0$/, '') + 'M';
    if (a >= 1e3) return (v / 1e3).toFixed(0) + 'K';
    return v.toLocaleString();
  }

  /** Approvals kwa aina (kutoka summary) */
  // each row opens My Approvals filtered to that kind of document
  get approvalItems(): { label: string; count: number; icon: string; color: string; kind: string }[] {
    const a = this.sum()?.approvals;
    if (!a) return [];
    const rows = [
      { key: 'payments', kind: 'payment', label: 'Technician payments', icon: 'fa-helmet-safety', color: '#3b82f6' },
      { key: 'invoices', kind: 'invoice', label: 'Supplier invoices', icon: 'fa-file-invoice', color: '#a855f7' },
      { key: 'siteFundRequests', kind: 'siteFundRequest', label: 'Site fund requests', icon: 'fa-wallet', color: '#f97316' },
      { key: 'requisitions', kind: 'requisition', label: 'Requisitions', icon: 'fa-clipboard-list', color: '#0ea5e9' },
      { key: 'lpos', kind: 'lpo', label: 'Purchase orders (LPO)', icon: 'fa-file-signature', color: '#14b8a6' },
      { key: 'letters', kind: 'letter', label: 'Letters', icon: 'fa-envelope', color: '#6366f1' },
    ];
    return rows.filter((r) => a[r.key]).map((r) => ({ label: r.label, count: a[r.key], icon: r.icon, color: r.color, kind: r.kind }));
  }

  /** Mambo yanayohitaji kushughulikiwa (kwa mtazamo mmoja) */
  get attention(): { level: string; icon: string; text: string; route?: string }[] {
    const d = this.sum();
    if (!d) return [];
    const out: { level: string; icon: string; text: string; route?: string }[] = [];
    if (d.siteFundAlerts?.count) out.push({ level: 'danger', icon: 'fa-triangle-exclamation', text: `${d.siteFundAlerts.count} storekeeper(s) spent site fund without approval (${this.compact(d.siteFundAlerts.total)})` });
    if (d.activities?.overdue) out.push({ level: 'danger', icon: 'fa-list-check', text: `${d.activities.overdue} activit${d.activities.overdue > 1 ? 'ies are' : 'y is'} overdue across your projects`, route: '/projects' });
    if (d.finance?.overdueInvoices) out.push({ level: 'danger', icon: 'fa-file-invoice', text: `${d.finance.overdueInvoices} supplier invoice(s) overdue`, route: '/projects' });
    if (d.store?.lowStock) out.push({ level: 'warning', icon: 'fa-boxes-stacked', text: `${d.store.lowStock} store item(s) at or below reorder level`, route: '/store' });
    if (d.letters?.urgent) out.push({ level: 'warning', icon: 'fa-envelope-open-text', text: `${d.letters.urgent} urgent letter(s) pending`, route: '/letters' });
    if (d.approvals?.total) out.push({ level: 'info', icon: 'fa-stamp', text: `${d.approvals.total} item(s) waiting for your approval` });
    if (d.notifications?.unread) out.push({ level: 'info', icon: 'fa-bell', text: `${d.notifications.unread} unread notification(s)` });
    return out;
  }

  get activityMax(): number {
    const m = this.sum()?.activities?.monthly || [];
    return Math.max(1, ...m.map((x: any) => Math.max(x.target, x.delivered)));
  }

  daysLeft(p: any): number | null {
    if (!p?.endDate) return null;
    return Math.ceil((new Date(p.endDate).getTime() - Date.now()) / 86400000);
  }

  ringDash(pct: number): string {
    const c = 2 * Math.PI * 22;
    return `${(Math.max(0, Math.min(100, +pct || 0)) / 100) * c} ${c}`;
  }

  eventDay(d: string): string {
    const x = new Date(d);
    const t = new Date();
    x.setHours(0, 0, 0, 0);
    t.setHours(0, 0, 0, 0);
    const n = Math.round((x.getTime() - t.getTime()) / 86400000);
    return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  }

  private applySummary(d: any): void {
    this.sum.set(d);
    // Kifupi (750M, 1.2B) ili kisikatike kwenye kadi; kiasi kamili kiko kwenye tooltip ya ukurasa husika
    const money = (n: number) => this.compact(n);
    const stats: Stat[] = [];

    if (d.projects) {
      stats.push({ label: 'Total Projects', value: `${d.projects.total}`, icon: 'building', color: 'blue',
        change: `${d.projects.createdThisYear} this year`, changeDir: 'up' });
      stats.push({ label: 'Active Projects', value: `${d.projects.active}`, icon: 'lightning-charge', color: 'green',
        change: `${d.projects.completed} completed`, changeDir: 'up' });
      stats.push({ label: 'Total Budget', value: money(d.projects.totalBudget), icon: 'cash-stack', color: 'purple',
        change: `${d.projects.avgProgress}% avg. progress`, changeDir: 'up' });
    }
    if (d.finance) {
      const budget = d.projects?.totalBudget || 0;
      const pct = budget > 0 ? ((d.finance.paidToDate / budget) * 100).toFixed(1) : '0';
      stats.push({ label: 'Paid to Date', value: money(d.finance.paidToDate), icon: 'check-circle', color: 'teal',
        change: `${pct}% of budget`, changeDir: 'up' });
    }
    if (d.letters) {
      stats.push({ label: 'Pending Letters', value: `${d.letters.pending}`, icon: 'envelope-open', color: 'orange',
        change: d.letters.urgent ? `${d.letters.urgent} urgent` : `${d.letters.pendingApproval} awaiting approval`, changeDir: 'down' });
    }
    if (d.store) {
      stats.push({ label: 'Low Stock Items', value: `${d.store.lowStock}`, icon: 'exclamation-triangle', color: 'red',
        change: d.store.lowStock > 0 ? 'Need reorder' : 'Stock level healthy', changeDir: d.store.lowStock > 0 ? 'down' : 'up' });
    }
    this.stats.set(stats);

    this.siteFundAlerts.set(d.siteFundAlerts?.count ? d.siteFundAlerts : null);
    this.pendingSpendRequests.set(d.approvals?.siteFundRequests || 0);
    this.pendingSpendProjects.set(d.siteFundRequestProjects || []);
    this.pendingSpendList.set(d.pendingSiteFundRequests || []);

    this.canSeeBudget.set(!!d.budget);
    if (d.budget) {
      this.budgetTotals.set({ budget: d.budget.totalBudget, paid: d.budget.totalPaid });
      this.budgetItems.set(d.budget.categories.slice(0, 4).map((c: any, i: number) => ({
        label: c.category,
        value: money(c.paid),
        pct: c.pct,
        color: this.budgetColors[i % this.budgetColors.length],
      })));
    }

    this.canSeeStore.set(!!d.store);
    this.lowStockItems.set((d.store?.lowStockItems || []).map((i: any) => ({
      name: i.name,
      qty: i.quantity,
      unit: i.unit,
      reorder: i.minQuantity,
      level: i.quantity === 0 ? 'empty' : 'low',
    })));

  }

  loadProjectsTable(): void {
    this.loading.set(true);
    const params: any = { page: this.currentPage, limit: this.pageSize };
    if (this.searchTerm) params.search = this.searchTerm;

    this.projectSvc.getAll(params).subscribe({
      next: (res: any) => {
        this.projects.set(res.data || []);
        this.totalItems.set(res.pagination?.total ?? (res.data || []).length);
        this.totalPages.set(res.pagination?.totalPages || 1);
        this.loading.set(false);
      },
      error: () => {
        this.projects.set([]);
        this.loading.set(false);
      },
    });
  }

  onProjectSearchChange(): void {
    if (this.searchDebounce) clearTimeout(this.searchDebounce);
    this.searchDebounce = setTimeout(() => {
      this.currentPage = 1;
      this.loadProjectsTable();
    }, 350);
  }

  goToProjectsPage(page: number): void {
    if (page < 1 || page > this.totalPages() || page === this.currentPage) return;
    this.currentPage = page;
    this.loadProjectsTable();
  }

  getProjectsPagesArray(): number[] {
    const arr = [];
    for (let i = 1; i <= this.totalPages(); i++) arr.push(i);
    return arr;
  }

  min(a: number, b: number): number {
    return Math.min(a, b);
  }

  getProjectManager(project: any): string {
    if (!project?.projectManager) return '—';

    return [project.projectManager.firstName, project.projectManager.lastName]
      .filter(Boolean)
      .join(' ');
  }
  getClientName(project: any): string {
    return (
      project?.clientInfo?.name ||
      project?.client?.name ||
      project?.clientName ||
      '—'
    );
  }
  getProgressColor(pct: number): string {
    if (pct >= 80) return '#16a34a';
    if (pct >= 50) return '#2563eb';
    if (pct >= 25) return '#d97706';
    return '#ef4444';
  }

  getStatusClass(s: string): string {
    const m: any = {
      Active: 'status-active',
      'On Hold': 'status-on-hold',
      Completed: 'status-completed',
      Cancelled: 'status-overdue',
    };
    return m[s] || 'status-pending';
  }

  // ── Site fund: idhinisha / kataa moja kwa moja kwenye dashboard ──
  get canApproveSpend(): boolean {
    return this.auth.hasPermission('finance:approve');
  }

  isOwnSpendRequest(r: any): boolean {
    const me = this.auth.currentUser()?.id;
    return !!me && (r.requestedById === me || r.storekeeperUserId === me);
  }

  private esc(s: string): string {
    const map: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return String(s || '').replace(/[&<>"']/g, (c) => map[c]);
  }

  private spendItemsHtml(r: any): string {
    const rows = (r.items || [])
      .map((i: any) => `<tr><td style="text-align:left;padding:2px 6px">${this.esc(i.description)}</td><td style="text-align:right;padding:2px 6px">${(+i.amount).toLocaleString()}</td></tr>`)
      .join('');
    return `<div style="font-size:13px;text-align:left"><b>${this.esc(this.personName(r.storekeeper))}</b> · ${this.esc(r.project?.code || r.project?.name || '')}<br>${this.esc(r.purpose)}</div>
      <table style="width:100%;font-size:12px;margin-top:8px;border-top:1px solid #eee">${rows}
      <tr><td style="text-align:right;padding:4px 6px"><b>Total</b></td><td style="text-align:right;padding:4px 6px"><b>${(+r.totalAmount).toLocaleString()} TZS</b></td></tr></table>`;
  }

  async approveSpend(r: any): Promise<void> {
    const res = await Swal.fire({
      title: `Approve ${r.requestNo}?`,
      html: this.spendItemsHtml(r),
      input: 'text',
      inputPlaceholder: 'Comment (optional)',
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#16a34a',
      confirmButtonText: 'Approve',
    });
    if (!res.isConfirmed) return;
    this.decidingId.set(r.id);
    this.financeSvc.approveSiteFundRequest(r.projectId, r.id, res.value || '').subscribe({
      next: (x: any) => this.afterSpendDecision(x?.message || 'Approved'),
      error: (err: any) => { this.decidingId.set(null); Swal.fire('Error', err?.error?.message || 'Failed.', 'error'); },
    });
  }

  async rejectSpend(r: any): Promise<void> {
    const res = await Swal.fire({
      title: `Reject ${r.requestNo}?`,
      html: this.spendItemsHtml(r),
      input: 'textarea',
      inputPlaceholder: 'Reason for rejection (required)',
      inputValidator: (v) => (!v || !v.trim() ? 'Give a reason' : null),
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#dc2626',
      confirmButtonText: 'Reject',
    });
    if (!res.isConfirmed) return;
    this.decidingId.set(r.id);
    this.financeSvc.rejectSiteFundRequest(r.projectId, r.id, res.value).subscribe({
      next: (x: any) => this.afterSpendDecision(x?.message || 'Rejected'),
      error: (err: any) => { this.decidingId.set(null); Swal.fire('Error', err?.error?.message || 'Failed.', 'error'); },
    });
  }

  openSpendDetail(r: any): void {
    this.spendDetail.set({ ...r, _summary: true });
    this.spendDetailAuthz.set(null);
    this.spendDetailLoading.set(true);
    this.financeSvc.getSiteFundRequest(r.projectId, r.id).subscribe({
      next: (res: any) => {
        const full = res?.data?.request;
        if (full) this.spendDetail.set({ ...full, project: r.project });
        this.spendDetailLoading.set(false);
      },
      error: () => this.spendDetailLoading.set(false),
    });
    this.financeSvc.getSiteFundAuthorization(r.projectId, { storekeeperUserId: r.storekeeperUserId }).subscribe({
      next: (res: any) => this.spendDetailAuthz.set(res?.data?.authorization || null),
    });
  }

  closeSpendDetail(): void {
    this.spendDetail.set(null);
  }

  personName(u: any): string {
    if (!u) return '—';
    return typeof u === 'string' ? u : `${u.firstName || ''} ${u.lastName || ''}`.trim();
  }

  spendTypeLabel(t: string): string {
    return ({ technician: 'Technician', supplier: 'Supplier', expense: 'Other expense' } as any)[t] || t;
  }

  spendTypeIcon(t: string): string {
    return ({ technician: 'bi-person-gear', supplier: 'bi-truck', expense: 'bi-receipt' } as any)[t] || 'bi-dot';
  }

  spendPayee(it: any): string {
    if (it.type === 'technician') return it.technician?.name || '—';
    if (it.type === 'supplier') return it.supplier?.name || '—';
    return it.category?.name || 'Other';
  }

  private afterSpendDecision(msg: string): void {
    this.decidingId.set(null);
    this.spendDetail.set(null);
    this.loadSummary();
    Swal.fire({ icon: 'success', title: msg, timer: 1600, showConfirmButton: false });
  }
}
