import { Component, OnInit, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

interface ApprovalItem {
  kind: string; kindLabel: string; id: string; ref: string | null; title: string; amount: number | null;
  action: string; status: string; waitingFor: string | null;
  project: { id: string; name: string; code: string } | null;
  createdAt: string; link: { path: string; query: Record<string, string> };
}

// Everything waiting for MY review / approval / signature, across projects —
// the dashboard's "Waiting for your approval" opens here. Each row opens the
// document itself (backend: services/myApprovals.js, same rules as the
// Approve buttons).
@Component({
  selector: 'app-my-approvals',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="page-header">
      <div>
        <h1 class="page-title">My Approvals</h1>
        <p class="page-subtitle">Documents waiting for your review, approval or signature. Click one to open it.</p>
      </div>
      <button class="btn btn-outline-secondary btn-sm" type="button" (click)="load()"><i class="fa fa-rotate me-1"></i>Refresh</button>
    </div>

    <div class="ma-chips mb-3">
      <button type="button" class="ma-chip" [class.active]="!kind()" (click)="setKind(null)">All <b>{{ items().length }}</b></button>
      @for (k of kinds(); track k.kind) {
        <button type="button" class="ma-chip" [class.active]="kind() === k.kind" (click)="setKind(k.kind)">{{ k.label }} <b>{{ k.count }}</b></button>
      }
    </div>

    @if (loading()) {
      <div class="d-flex justify-content-center py-5"><div class="spinner-border text-primary"></div></div>
    } @else if (!shown().length) {
      <div class="card"><div class="card-body text-center py-5 text-muted">
        <i class="fa fa-circle-check fa-2x text-success mb-2 d-block"></i>
        <b>Nothing is waiting for you.</b><div class="small">You're all caught up.</div>
      </div></div>
    } @else {
      <div class="card">
        <div class="table-responsive">
          <table class="table table-hover align-middle mb-0">
            <thead class="table-light">
              <tr><th>Document</th><th>Project</th><th>Your step</th><th class="text-end">Amount</th><th>Waiting since</th><th></th></tr>
            </thead>
            <tbody>
              @for (a of shown(); track a.kind + a.id) {
                <tr class="ma-row" [routerLink]="a.link.path" [queryParams]="a.link.query">
                  <td>
                    <div class="small text-muted">{{ a.kindLabel }}</div>
                    <div class="fw-600 text-truncate" style="max-width:320px" [title]="a.ref || a.title">{{ a.ref || a.title }}</div>
                    @if (a.ref) { <div class="small text-truncate" style="max-width:320px" [title]="a.title">{{ a.title }}</div> }
                  </td>
                  <td class="small">{{ a.project ? (a.project.code || a.project.name) : '—' }}</td>
                  <td>
                    <span class="badge" [ngClass]="actionClass(a.action)">{{ actionLabel(a.action) }}</span>
                    @if (a.waitingFor) { <div class="small text-muted mt-1">{{ a.waitingFor }}</div> }
                  </td>
                  <td class="text-end fw-600">{{ a.amount !== null ? (a.amount | number:'1.0-0') : '' }}</td>
                  <td class="small text-nowrap">{{ a.createdAt | date:'dd MMM yyyy' }}</td>
                  <td class="text-end"><span class="btn btn-sm btn-primary">Open <i class="fa fa-arrow-right ms-1"></i></span></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    }
  `,
  styles: [`
    .fw-600 { font-weight: 600; }
    .ma-chips { display: flex; flex-wrap: wrap; gap: 8px; }
    .ma-chip { border: 1px solid #e5e7eb; background: #fff; border-radius: 999px; padding: 5px 14px; font-size: 13px; }
    .ma-chip b { margin-left: 4px; color: #2563eb; }
    .ma-chip.active { background: #2563eb; color: #fff; border-color: #2563eb; }
    .ma-chip.active b { color: #fff; }
    .ma-row { cursor: pointer; }
  `],
})
export class MyApprovalsComponent implements OnInit {
  items = signal<ApprovalItem[]>([]);
  loading = signal(true);
  kind = signal<string | null>(null);

  kinds = computed(() => {
    const map = new Map<string, { kind: string; label: string; count: number }>();
    for (const a of this.items()) {
      const k = map.get(a.kind) || { kind: a.kind, label: a.kindLabel, count: 0 };
      k.count++;
      map.set(a.kind, k);
    }
    return [...map.values()];
  });
  shown = computed(() => (this.kind() ? this.items().filter((a) => a.kind === this.kind()) : this.items()));

  constructor(private http: HttpClient, private route: ActivatedRoute, private router: Router) {}

  ngOnInit(): void {
    this.kind.set(this.route.snapshot.queryParamMap.get('kind'));
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.http.get<any>(`${environment.apiUrl}/dashboard/approvals`).subscribe({
      next: (r) => { this.items.set(r?.data?.items || []); this.loading.set(false); },
      error: () => { this.items.set([]); this.loading.set(false); },
    });
  }

  setKind(k: string | null): void {
    this.kind.set(k);
    this.router.navigate([], { queryParams: { kind: k }, replaceUrl: true });
  }

  actionLabel(a: string): string {
    return a === 'review' ? 'Review' : a === 'sign' ? 'Sign' : 'Approve';
  }

  actionClass(a: string): string {
    return a === 'review' ? 'bg-info' : a === 'sign' ? 'bg-primary' : 'bg-success';
  }
}
