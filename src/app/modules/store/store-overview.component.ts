import { Component, OnInit, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

type StoreTab = 'overview' | 'items' | 'receive' | 'receipts' | 'issue' | 'issues';

const TABS: { key: StoreTab; label: string; icon: string }[] = [
  { key: 'overview', label: 'Overview', icon: 'fa-chart-pie' },
  { key: 'items', label: 'Items', icon: 'fa-boxes-stacked' },
  { key: 'receive', label: 'To receive', icon: 'fa-truck-ramp-box' },
  { key: 'receipts', label: 'All GRNs', icon: 'fa-receipt' },
  { key: 'issue', label: 'To issue', icon: 'fa-dolly' },
  { key: 'issues', label: 'All MINs', icon: 'fa-clipboard-list' },
];

const TYPE_LABEL: Record<string, string> = {
  lpo_receive: 'LPO received', direct_receive: 'LPO received', transfer_in: 'From central store',
  return_to_store: 'Returned from site', return_to_central: 'Returned to central', adjustment_in: 'Adjustment (+)',
  rn_issue: 'Requisition issued', worker_issue: 'Issued to worker', transfer_out: 'Sent to project', adjustment_out: 'Adjustment (−)',
};

// Company-wide Store (menu "Store"): stock in the central store and every
// project store the user can access, all goods received (GRN) and issued
// (MIN), and what is waiting to be received / issued. Receiving and issuing
// are done inside the project (LPO → Receive, Requisition → Issue) — the
// rows here open that document. Backend: controllers/storeOverviewController.js
@Component({
  selector: 'app-store-overview',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="page-header">
      <div>
        <h1 class="page-title">Store</h1>
        <p class="page-subtitle">Stock in the central store and all project stores, goods received (GRN) and issued (MIN).</p>
      </div>
    </div>

    <ul class="nav nav-tabs mb-3 flex-nowrap overflow-auto">
      @for (t of tabs; track t.key) {
        <li class="nav-item">
          <a class="nav-link text-nowrap" [class.active]="tab() === t.key" [routerLink]="t.key === 'overview' ? '/store' : '/store/' + t.key">
            <i class="fa {{ t.icon }} me-1"></i>{{ t.label }}
            @if (t.key === 'receive' && pending()?.toReceive?.length) { <span class="badge bg-warning text-dark ms-1">{{ pending().toReceive.length }}</span> }
            @if (t.key === 'issue' && pending()?.toIssue?.length) { <span class="badge bg-warning text-dark ms-1">{{ pending().toIssue.length }}</span> }
          </a>
        </li>
      }
    </ul>

    @if (loading()) {
      <div class="d-flex justify-content-center py-5"><div class="spinner-border text-primary"></div></div>
    } @else {
      @switch (tab()) {
        @case ('overview') {
          @if (overview(); as o) {
            <div class="row g-3 mb-3">
              <div class="col-md-3 col-6"><div class="st-kpi"><span>Items in stock</span><b>{{ o.totals.items }}</b></div></div>
              <div class="col-md-3 col-6"><div class="st-kpi"><span>Stock value (TZS)</span><b>{{ o.totals.value | number:'1.0-0' }}</b></div></div>
              <a class="col-md-3 col-6 text-decoration-none" routerLink="/store/receipts"><div class="st-kpi link"><span>Received · last 30 days</span><b>{{ o.totals.receivedLast30 }}</b></div></a>
              <a class="col-md-3 col-6 text-decoration-none" routerLink="/store/issues"><div class="st-kpi link"><span>Issued · last 30 days</span><b>{{ o.totals.issuedLast30 }}</b></div></a>
            </div>
            <div class="card">
              <div class="card-header"><h6 class="fw-600 mb-0">Stores</h6></div>
              <div class="table-responsive">
                <table class="table table-hover align-middle mb-0">
                  <thead class="table-light"><tr><th>Store</th><th class="text-end">Items in stock</th><th class="text-end">Out of stock</th><th class="text-end">Value (TZS)</th><th></th></tr></thead>
                  <tbody>
                    <tr class="clickable" routerLink="/store/items" [queryParams]="{ store: 'central' }">
                      <td><i class="fa fa-warehouse me-2 text-primary"></i><b>Central store</b>
                        @if (o.central.low) { <span class="badge bg-warning text-dark ms-2">{{ o.central.low }} low</span> }</td>
                      <td class="text-end">{{ o.central.items }}</td><td class="text-end">—</td>
                      <td class="text-end">{{ o.central.value | number:'1.0-0' }}</td>
                      <td class="text-end"><i class="fa fa-chevron-right text-muted"></i></td>
                    </tr>
                    @for (p of o.projects; track p.id) {
                      <tr class="clickable" routerLink="/store/items" [queryParams]="{ store: p.id }">
                        <td><i class="fa fa-building me-2 text-muted"></i>{{ p.name }} <span class="text-muted small">{{ p.code }}</span></td>
                        <td class="text-end">{{ p.items }}</td>
                        <td class="text-end" [class.text-danger]="p.outOfStock">{{ p.outOfStock }}</td>
                        <td class="text-end">{{ p.value | number:'1.0-0' }}</td>
                        <td class="text-end"><i class="fa fa-chevron-right text-muted"></i></td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </div>
          }
        }

        @case ('items') {
          <div class="d-flex flex-wrap gap-2 mb-3">
            <select class="form-select form-select-sm w-auto" [ngModel]="store()" (ngModelChange)="setStore($event)">
              <option value="all">All stores</option>
              <option value="central">Central store</option>
              @for (p of projectsList(); track p.id) { <option [value]="p.id">{{ p.name }}</option> }
            </select>
            <input class="form-control form-control-sm w-auto" placeholder="Search item…" [ngModel]="search()" (ngModelChange)="search.set($event)">
          </div>
          <div class="card"><div class="table-responsive">
            <table class="table table-hover align-middle mb-0">
              <thead class="table-light"><tr><th>Item</th><th>Store</th><th class="text-end">Quantity</th><th class="text-end">Reserved</th><th class="text-end">Unit cost</th><th></th></tr></thead>
              <tbody>
                @for (i of filteredItems(); track i.id) {
                  <tr [class.clickable]="i.project" (click)="i.project && openProjectStore(i.project.id)">
                    <td class="fw-600">{{ i.description }}</td>
                    <td class="small">{{ i.storeName }}</td>
                    <td class="text-end" [class.text-danger]="i.quantity <= 0" [class.text-warning]="i.minQuantity && i.quantity <= i.minQuantity">{{ i.quantity | number:'1.0-2' }} {{ i.unit }}</td>
                    <td class="text-end">{{ i.reserved ? (i.reserved | number:'1.0-2') : '' }}</td>
                    <td class="text-end">{{ i.unitCost !== null ? (i.unitCost | number:'1.0-0') : '—' }}</td>
                    <td class="text-end">@if (i.project) { <i class="fa fa-chevron-right text-muted"></i> }</td>
                  </tr>
                } @empty { <tr><td colspan="6" class="text-center text-muted py-4">No items.</td></tr> }
              </tbody>
            </table>
          </div></div>
        }

        @case ('receive') {
          <p class="small text-muted">LPOs sent to suppliers and waiting for delivery. Open one to receive the goods (this creates the GRN).</p>
          <div class="card"><div class="table-responsive">
            <table class="table table-hover align-middle mb-0">
              <thead class="table-light"><tr><th>LPO</th><th>Supplier</th><th>Project</th><th>Status</th><th class="text-end">Total (TZS)</th><th></th></tr></thead>
              <tbody>
                @for (l of pending()?.toReceive || []; track l.id) {
                  <tr class="clickable" [routerLink]="l.link.path" [queryParams]="l.link.query">
                    <td class="fw-600">{{ l.ref }}</td><td>{{ l.supplier || '—' }}</td>
                    <td class="small">{{ l.project?.code || l.project?.name }}</td>
                    <td><span class="badge bg-info">{{ l.status | titlecase }}</span></td>
                    <td class="text-end">{{ l.total | number:'1.0-0' }}</td>
                    <td class="text-end"><span class="btn btn-sm btn-primary">Receive <i class="fa fa-arrow-right ms-1"></i></span></td>
                  </tr>
                } @empty { <tr><td colspan="6" class="text-center text-muted py-4">Nothing waiting for delivery.</td></tr> }
              </tbody>
            </table>
          </div></div>
        }

        @case ('issue') {
          <p class="small text-muted">Approved requisitions waiting for materials to be issued. Open one to issue (this creates the MIN).</p>
          <div class="card"><div class="table-responsive">
            <table class="table table-hover align-middle mb-0">
              <thead class="table-light"><tr><th>Requisition</th><th>Site / purpose</th><th>Project</th><th>Date</th><th></th></tr></thead>
              <tbody>
                @for (r of pending()?.toIssue || []; track r.id) {
                  <tr class="clickable" [routerLink]="r.link.path" [queryParams]="r.link.query">
                    <td class="fw-600">{{ r.ref }}</td><td>{{ r.title || '—' }}</td>
                    <td class="small">{{ r.project?.code || r.project?.name }}</td>
                    <td class="small">{{ r.date | date:'dd MMM yyyy' }}</td>
                    <td class="text-end"><span class="btn btn-sm btn-success">Issue <i class="fa fa-arrow-right ms-1"></i></span></td>
                  </tr>
                } @empty { <tr><td colspan="5" class="text-center text-muted py-4">Nothing waiting to be issued.</td></tr> }
              </tbody>
            </table>
          </div></div>
        }

        @default {
          <!-- receipts (GRN) / issues (MIN) -->
          <div class="d-flex flex-wrap gap-2 mb-3">
            <select class="form-select form-select-sm w-auto" [ngModel]="store()" (ngModelChange)="setStore($event)">
              <option value="all">All stores</option>
              <option value="central">Central store</option>
              @for (p of projectsList(); track p.id) { <option [value]="p.id">{{ p.name }}</option> }
            </select>
            <input class="form-control form-control-sm w-auto" placeholder="Search item / reference…" [ngModel]="search()" (ngModelChange)="search.set($event)" (keyup.enter)="loadMovements(1)">
            <button class="btn btn-sm btn-outline-secondary" type="button" (click)="loadMovements(1)"><i class="fa fa-magnifying-glass"></i></button>
          </div>
          <div class="card"><div class="table-responsive">
            <table class="table table-hover align-middle mb-0">
              <thead class="table-light"><tr><th>Date</th><th>Item</th><th>Store</th><th>Type</th><th>Reference</th><th class="text-end">Qty</th><th>By</th></tr></thead>
              <tbody>
                @for (m of movements(); track m.id) {
                  <tr [class.clickable]="m.project" (click)="openMovement(m)">
                    <td class="small text-nowrap">{{ m.createdAt | date:'dd MMM yyyy, HH:mm' }}</td>
                    <td class="fw-600">{{ m.description }}</td>
                    <td class="small">{{ m.project ? (m.project.code || m.project.name) : 'Central store' }}</td>
                    <td class="small">{{ typeLabel(m.transactionType) }}</td>
                    <td class="small">{{ m.referenceNo || '—' }}</td>
                    <td class="text-end text-nowrap" [class.text-success]="m.quantityIn" [class.text-danger]="m.quantityOut">
                      {{ m.quantityIn ? '+' + (m.quantityIn | number:'1.0-2') : '−' + (m.quantityOut | number:'1.0-2') }} {{ m.unit }}
                    </td>
                    <td class="small">{{ m.performedBy || '—' }}</td>
                  </tr>
                } @empty { <tr><td colspan="7" class="text-center text-muted py-4">No records.</td></tr> }
              </tbody>
            </table>
          </div>
          @if (pages() > 1) {
            <div class="card-footer d-flex justify-content-between align-items-center">
              <button class="btn btn-sm btn-outline-secondary" [disabled]="page() <= 1" (click)="loadMovements(page() - 1)"><i class="fa fa-chevron-left"></i></button>
              <span class="small">Page {{ page() }} of {{ pages() }}</span>
              <button class="btn btn-sm btn-outline-secondary" [disabled]="page() >= pages()" (click)="loadMovements(page() + 1)"><i class="fa fa-chevron-right"></i></button>
            </div>
          }
          </div>
        }
      }
    }
  `,
  styles: [`
    .fw-600 { font-weight: 600; }
    .clickable { cursor: pointer; }
    .st-kpi { background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 14px 16px; height: 100%; }
    .st-kpi span { display: block; font-size: 12px; color: #6b7280; }
    .st-kpi b { font-size: 22px; color: #111827; }
    .st-kpi.link:hover { border-color: #2563eb; }
  `],
})
export class StoreOverviewComponent implements OnInit {
  private api = `${environment.apiUrl}/store`;
  tabs = TABS;
  tab = signal<StoreTab>('overview');
  loading = signal(true);
  overview = signal<any>(null);
  items = signal<any[]>([]);
  projectsList = signal<{ id: string; name: string; code: string }[]>([]);
  pending = signal<any>(null);
  movements = signal<any[]>([]);
  page = signal(1);
  pages = signal(1);
  store = signal('all');
  search = signal('');

  filteredItems = computed(() => {
    const q = this.search().trim().toLowerCase();
    return q ? this.items().filter((i) => (i.description || '').toLowerCase().includes(q)) : this.items();
  });

  constructor(private http: HttpClient, private route: ActivatedRoute, private router: Router) {}

  ngOnInit(): void {
    this.route.paramMap.subscribe((pm) => {
      const t = (pm.get('tab') || 'overview') as StoreTab;
      this.tab.set(TABS.some((x) => x.key === t) ? t : 'overview');
      const q = this.route.snapshot.queryParamMap;
      this.store.set(q.get('store') || 'all');
      this.search.set(q.get('search') || '');
      this.loadTab();
    });
    this.http.get<any>(`${this.api}/pending`).subscribe({ next: (r) => this.pending.set(r?.data || null) });
  }

  private loadTab(): void {
    this.loading.set(true);
    const done = () => this.loading.set(false);
    switch (this.tab()) {
      case 'overview':
        this.http.get<any>(`${this.api}/overview`).subscribe({ next: (r) => { this.overview.set(r?.data); done(); }, error: done });
        break;
      case 'items':
        this.http.get<any>(`${this.api}/items`, { params: { store: this.store() } }).subscribe({
          next: (r) => { this.items.set(r?.data?.items || []); this.projectsList.set(r?.data?.projects || []); done(); }, error: done,
        });
        break;
      case 'receive':
      case 'issue':
        this.http.get<any>(`${this.api}/pending`).subscribe({ next: (r) => { this.pending.set(r?.data || null); done(); }, error: done });
        break;
      default:
        if (!this.projectsList().length) {
          this.http.get<any>(`${this.api}/items`, { params: { store: 'central' } }).subscribe({ next: (r) => this.projectsList.set(r?.data?.projects || []) });
        }
        this.loadMovements(1);
    }
  }

  loadMovements(page: number): void {
    this.loading.set(true);
    const params: any = { direction: this.tab() === 'issues' ? 'out' : 'in', store: this.store(), page, limit: 25 };
    if (this.search().trim()) params.search = this.search().trim();
    this.http.get<any>(`${this.api}/movements`, { params }).subscribe({
      next: (r) => {
        this.movements.set(r?.data || []);
        this.page.set(r?.pagination?.page || page);
        this.pages.set(r?.pagination?.totalPages || r?.pagination?.pages || 1);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  setStore(v: string): void {
    this.store.set(v);
    this.router.navigate([], { queryParams: { store: v === 'all' ? null : v }, queryParamsHandling: 'merge', replaceUrl: true });
    if (this.tab() === 'items') this.loadTab();
    else this.loadMovements(1);
  }

  typeLabel(t: string): string { return TYPE_LABEL[t] || t; }

  openProjectStore(projectId: string): void {
    this.router.navigate(['/projects', projectId, 'procurement'], { queryParams: { tab: 'issues' } });
  }

  openMovement(m: any): void {
    if (!m.project) return;
    if (m.referenceType === 'lpo' && m.referenceId) this.router.navigate(['/projects', m.project.id, 'lpo'], { queryParams: { open: m.referenceId } });
    else if (m.referenceType === 'requisition' && m.referenceId) this.router.navigate(['/projects', m.project.id, 'requisitions'], { queryParams: { open: m.referenceId } });
    else this.openProjectStore(m.project.id);
  }
}
