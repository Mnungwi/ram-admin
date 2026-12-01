import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ProjectService } from '../../../../core/services/domain.services';
import { EVENT_TYPE_META } from '../../../../core/services/event.service';

/**
 * Overview ya mradi — taarifa zote muhimu kwa mtazamo mmoja:
 * afya ya ratiba, fedha, malipo ya mteja, kazi, mambo yanayohitaji kushughulikiwa,
 * yanayokuja, approvals, timu, procurement, site fund, usalama na nyaraka.
 * Data yote inatoka kwenye GET /projects/:id/summary (inazingatia ruhusa za mtumiaji).
 */
@Component({
  selector: 'app-overview',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './overview.component.html',
  styleUrls: ['./overview.component.css'],
})
export class OverviewComponent implements OnInit {
  projectId = '';
  loading = true;
  error = '';
  d: any = null;

  readonly typeMeta: Record<string, { label: string; icon: string; color: string; soft: string }> = EVENT_TYPE_META;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private projectSvc: ProjectService,
  ) {}

  ngOnInit(): void {
    this.route.parent?.params.subscribe((params) => {
      this.projectId = params['id'];
      this.load();
    });
  }

  load(): void {
    this.loading = true;
    this.error = '';
    this.projectSvc.getSummary(this.projectId).subscribe({
      next: (res: any) => {
        this.d = res?.data;
        this.loading = false;
      },
      error: (err: any) => {
        this.loading = false;
        this.error = err?.error?.message || 'Could not load the project overview.';
      },
    });
  }

  // ── Formatting ──
  money(n: any): string {
    const v = +n || 0;
    const a = Math.abs(v);
    if (a >= 1e9) return (v / 1e9).toFixed(a >= 1e10 ? 1 : 2).replace(/\.0+$/, '') + 'B';
    if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.0+$/, '') + 'M';
    if (a >= 1e3) return (v / 1e3).toFixed(0) + 'K';
    return v.toLocaleString();
  }

  full(n: any): string {
    return (+n || 0).toLocaleString();
  }

  pctLabel(n: number): string {
    if (n == null) return '—';
    return n > 999 ? '>999%' : `${Math.round(n)}%`;
  }

  bar(n: number): number {
    return Math.max(0, Math.min(100, +n || 0));
  }

  get cur(): string {
    return this.d?.project?.currency || 'TZS';
  }

  // ── Afya ──
  readonly scheduleMeta: Record<string, { label: string; color: string; icon: string }> = {
    ahead: { label: 'Ahead of schedule', color: '#16a34a', icon: 'fa-rocket' },
    on_track: { label: 'On track', color: '#16a34a', icon: 'fa-circle-check' },
    at_risk: { label: 'Slightly behind', color: '#d97706', icon: 'fa-triangle-exclamation' },
    behind: { label: 'Behind schedule', color: '#dc2626', icon: 'fa-gauge-simple-low' },
    overdue: { label: 'Past end date', color: '#dc2626', icon: 'fa-calendar-xmark' },
  };

  get sched() {
    return this.d?.schedule ? this.scheduleMeta[this.d.schedule.status] : null;
  }

  budgetColor(p: number): string {
    return p > 100 ? '#dc2626' : p >= 75 ? '#f59e0b' : '#16a34a';
  }

  /** Mzunguko wa maendeleo (SVG) */
  ring(p: number): string {
    const c = 2 * Math.PI * 42;
    return `${(this.bar(p) / 100) * c} ${c}`;
  }

  get maxMonthly(): number {
    return Math.max(1, ...(this.d?.monthly || []).map((m: any) => m.amount));
  }

  get monthlyTotal(): number {
    return (this.d?.monthly || []).reduce((s: number, m: any) => s + m.amount, 0);
  }

  // ── Mpangilio wa "Coming up": events + activities zinazokaribia ──
  get upcoming(): any[] {
    const ev = (this.d?.events?.upcoming || []).map((e: any) => ({
      kind: 'event',
      id: e.id,
      title: e.title,
      date: e.startAt,
      allDay: e.allDay,
      sub: e.location || this.typeMeta[e.type]?.label,
      icon: this.typeMeta[e.type]?.icon || 'fa-calendar',
      color: this.typeMeta[e.type]?.color || '#6366f1',
      soft: this.typeMeta[e.type]?.soft || '#eef2ff',
    }));
    const acts = (this.d?.activities?.dueSoon || []).map((a: any) => ({
      kind: 'activity',
      id: a.id,
      title: a.name,
      date: a.dueDate,
      allDay: true,
      sub: `Activity due · ${Math.round(a.progress)}% done`,
      icon: 'fa-list-check',
      color: '#0ea5e9',
      soft: '#e0f2fe',
    }));
    return [...ev, ...acts].sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(0, 6);
  }

  daysTo(d: string): string {
    const x = new Date(d);
    const t = new Date();
    x.setHours(0, 0, 0, 0);
    t.setHours(0, 0, 0, 0);
    const n = Math.round((x.getTime() - t.getTime()) / 86400000);
    if (n === 0) return 'Today';
    if (n === 1) return 'Tomorrow';
    if (n < 0) return `${-n}d ago`;
    return `in ${n}d`;
  }

  readonly recentMeta: Record<string, { icon: string; color: string; label: string }> = {
    technician: { icon: 'fa-helmet-safety', color: '#3b82f6', label: 'Technician' },
    invoice: { icon: 'fa-file-invoice', color: '#a855f7', label: 'Invoice payment' },
    expense: { icon: 'fa-receipt', color: '#f59e0b', label: 'Expense' },
    other: { icon: 'fa-money-check-dollar', color: '#0d9488', label: 'Other payment' },
  };

  initials(name: string): string {
    return (name || '?').split(' ').map((s) => s[0]).slice(0, 2).join('').toUpperCase();
  }

  /** Viungo kama "finance?tab=ipc" → tab ya project husika */
  go(link: string | null): void {
    if (!link) return;
    const [path, qs] = link.split('?');
    const queryParams: any = {};
    if (qs) qs.split('&').forEach((kv) => { const [k, v] = kv.split('='); queryParams[k] = v; });
    this.router.navigate(['/projects', this.projectId, path], { queryParams });
  }

  openEvent(id: string): void {
    this.router.navigate(['/events'], { queryParams: { event: id } });
  }
}
