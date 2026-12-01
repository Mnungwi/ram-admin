import { Component, HostListener, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { EVENT_STATUS_META, EVENT_TYPE_META, EventService, EventType } from '../../core/services/event.service';
import { ProjectService } from '../../core/services/domain.services';
import { AuthService } from '../../core/services/auth.service';
import { EventFormComponent } from './event-form.component';
import { EventDetailComponent } from './event-detail.component';

type View = 'month' | 'week' | 'agenda';

interface DayCell {
  date: Date;
  key: string;
  inMonth: boolean;
  isToday: boolean;
  isWeekend: boolean;
  events: any[];
  dues: any[];
}

/**
 * Kalenda ya events: Month / Week / Agenda, vichujio (project, aina, zangu tu),
 * paneli ya pembeni (leo, zinazokuja, zilizochelewa), na drawer ya maelezo kamili.
 */
@Component({
  selector: 'app-events',
  standalone: true,
  imports: [CommonModule, FormsModule, EventFormComponent, EventDetailComponent],
  templateUrl: './events.component.html',
  styleUrls: ['./events.component.css'],
})
export class EventsComponent implements OnInit {
  readonly typeMeta: Record<string, { label: string; icon: string; color: string; soft: string }> = EVENT_TYPE_META;
  readonly types = Object.keys(EVENT_TYPE_META) as EventType[];
  readonly statusMeta: Record<string, { label: string; color: string; icon: string }> = EVENT_STATUS_META;
  readonly weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  view: View = 'month';
  cursor = new Date(); // mwezi/wiki inayoonyeshwa
  loading = false;

  events: any[] = [];
  side: any[] = []; // kwa paneli ya pembeni (overdue / upcoming)
  projects: any[] = [];

  // Vichujio
  projectId = '';
  onlyMine = false;
  hideDone = false;
  search = '';
  activeTypes = new Set<EventType>();

  cells: DayCell[] = [];
  weekDays: DayCell[] = [];
  agenda: { date: Date; key: string; events: any[] }[] = [];

  // Modals
  showForm = false;
  formEvent: any = null;
  formDate: Date | null = null;
  detailId: string | null = null;
  dayPopover: DayCell | null = null;

  constructor(
    private svc: EventService,
    private projectSvc: ProjectService,
    public auth: AuthService,
    private route: ActivatedRoute,
    private router: Router,
  ) {}

  ngOnInit(): void {
    this.projectSvc.getAll({ limit: 500 }).subscribe({
      next: (res: any) => (this.projects = res?.data?.projects || (Array.isArray(res?.data) ? res.data : [])),
    });
    this.route.queryParamMap.subscribe((q) => {
      const id = q.get('event');
      if (id) this.detailId = id;
      const pid = q.get('projectId');
      if (pid && pid !== this.projectId) this.projectId = pid;
    });
    this.load();
    this.loadSide();
  }

  // ══════════════════════════════════════════════════════════
  // TAREHE
  // ══════════════════════════════════════════════════════════
  private key(d: Date): string {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  private startOfDay(d: Date): Date {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }
  private addDays(d: Date, n: number): Date {
    const x = new Date(d);
    x.setDate(x.getDate() + n);
    return x;
  }
  private startOfWeek(d: Date): Date {
    const x = this.startOfDay(d);
    const dow = (x.getDay() + 6) % 7; // Jumatatu = 0
    return this.addDays(x, -dow);
  }

  get range(): { from: Date; to: Date } {
    if (this.view === 'week') {
      const from = this.startOfWeek(this.cursor);
      return { from, to: this.addDays(from, 7) };
    }
    if (this.view === 'agenda') {
      const from = this.startOfDay(this.cursor);
      return { from, to: this.addDays(from, 31) };
    }
    const first = new Date(this.cursor.getFullYear(), this.cursor.getMonth(), 1);
    const from = this.startOfWeek(first);
    return { from, to: this.addDays(from, 42) };
  }

  get title(): string {
    if (this.view === 'week') {
      const { from } = this.range;
      const to = this.addDays(from, 6);
      const sameMonth = from.getMonth() === to.getMonth();
      return `${from.toLocaleDateString('en-GB', { day: 'numeric', month: sameMonth ? undefined : 'short' })} – ${to.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
    }
    if (this.view === 'agenda') {
      const { from, to } = this.range;
      return `${from.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} – ${this.addDays(to, -1).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
    }
    return this.cursor.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  }

  setView(v: View): void {
    this.view = v;
    this.load();
  }

  move(dir: -1 | 1): void {
    const c = new Date(this.cursor);
    if (this.view === 'month') c.setMonth(c.getMonth() + dir, 1);
    else if (this.view === 'week') c.setDate(c.getDate() + 7 * dir);
    else c.setDate(c.getDate() + 30 * dir);
    this.cursor = c;
    this.load();
  }

  goToday(): void {
    this.cursor = new Date();
    this.load();
  }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (this.showForm || this.detailId) return;
    const tag = (e.target as HTMLElement)?.tagName;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
    if (e.key === 'ArrowLeft') this.move(-1);
    if (e.key === 'ArrowRight') this.move(1);
    if (e.key.toLowerCase() === 't') this.goToday();
    if (e.key.toLowerCase() === 'n') this.openNew();
  }

  // ══════════════════════════════════════════════════════════
  // DATA
  // ══════════════════════════════════════════════════════════
  private params(extra: any = {}): any {
    return {
      projectId: this.projectId || undefined,
      mine: this.onlyMine ? '1' : undefined,
      search: this.search.trim() || undefined,
      ...extra,
    };
  }

  load(): void {
    const { from, to } = this.range;
    this.loading = true;
    this.svc.list(this.params({ from: from.toISOString(), to: to.toISOString() })).subscribe({
      next: (res: any) => {
        this.events = res?.data?.events || [];
        this.loading = false;
        this.build();
      },
      error: () => {
        this.events = [];
        this.loading = false;
        this.build();
      },
    });
  }

  loadSide(): void {
    const now = new Date();
    this.svc.list({ from: this.addDays(now, -120).toISOString(), to: this.addDays(now, 30).toISOString() }).subscribe({
      next: (res: any) => (this.side = res?.data?.events || []),
    });
  }

  refresh(): void {
    this.load();
    this.loadSide();
  }

  onFilterChange(): void {
    this.load();
  }

  toggleType(t: EventType): void {
    if (this.activeTypes.has(t)) this.activeTypes.delete(t);
    else this.activeTypes.add(t);
    this.build();
  }

  private visible(e: any): boolean {
    if (this.activeTypes.size && !this.activeTypes.has(e.type)) return false;
    if (this.hideDone && ['completed', 'cancelled'].includes(e.status)) return false;
    return true;
  }

  get shown(): any[] {
    return this.events.filter((e) => this.visible(e));
  }

  /** Panga events kwenye siku (event ya siku nyingi inaonekana kila siku) */
  private build(): void {
    const { from, to } = this.range;
    const todayKey = this.key(new Date());
    const days: DayCell[] = [];
    for (let d = new Date(from); d < to; d = this.addDays(d, 1)) {
      days.push({
        date: new Date(d),
        key: this.key(d),
        inMonth: d.getMonth() === this.cursor.getMonth(),
        isToday: this.key(d) === todayKey,
        isWeekend: d.getDay() === 0 || d.getDay() === 6,
        events: [],
        dues: [],
      });
    }
    const byKey = new Map(days.map((c) => [c.key, c]));
    for (const e of this.shown) {
      const s = this.startOfDay(new Date(e.startAt));
      const en = this.startOfDay(new Date(e.endAt || e.startAt));
      for (let d = new Date(s); d <= en; d = this.addDays(d, 1)) {
        const cell = byKey.get(this.key(d));
        if (cell) cell.events.push(e);
      }
      if (e.dueAt) {
        const dk = this.key(new Date(e.dueAt));
        const cell = byKey.get(dk);
        if (cell && !cell.events.includes(e)) cell.dues.push(e);
      }
    }
    for (const c of days) c.events.sort((a, b) => +new Date(a.startAt) - +new Date(b.startAt));
    this.cells = days;
    this.weekDays = this.view === 'week' ? days : [];
    this.agenda = this.view === 'agenda' ? days.filter((c) => c.events.length || c.dues.length).map((c) => ({ date: c.date, key: c.key, events: [...c.events, ...c.dues] })) : [];
  }

  // ══════════════════════════════════════════════════════════
  // PANELI YA PEMBENI
  // ══════════════════════════════════════════════════════════
  private open(e: any): boolean {
    return !['completed', 'cancelled'].includes(e.status);
  }

  get overdue(): any[] {
    const now = Date.now();
    return this.side.filter((e) => this.open(e) && e.dueAt && new Date(e.dueAt).getTime() < now).sort((a, b) => +new Date(a.dueAt) - +new Date(b.dueAt));
  }

  get today(): any[] {
    const k = this.key(new Date());
    return this.side
      .filter((e) => this.key(new Date(e.startAt)) === k || (e.dueAt && this.key(new Date(e.dueAt)) === k))
      .sort((a, b) => +new Date(a.startAt) - +new Date(b.startAt));
  }

  get upcoming(): any[] {
    const now = Date.now();
    const end = this.addDays(new Date(), 8).getTime();
    const todayKey = this.key(new Date());
    return this.side
      .filter((e) => this.open(e) && new Date(e.startAt).getTime() > now && new Date(e.startAt).getTime() < end && this.key(new Date(e.startAt)) !== todayKey)
      .sort((a, b) => +new Date(a.startAt) - +new Date(b.startAt))
      .slice(0, 8);
  }

  get myPending(): number {
    const me = this.auth.currentUser()?.id;
    return this.side.filter((e) => this.open(e) && this.assigneesOf(e).some((a: any) => a.userId === me && a.status !== 'done')).length;
  }

  // ══════════════════════════════════════════════════════════
  // UI HELPERS
  // ══════════════════════════════════════════════════════════
  meta(e: any) {
    return this.typeMeta[e?.type as EventType] || this.typeMeta.other;
  }

  isOverdue(e: any): boolean {
    return this.open(e) && !!e.dueAt && new Date(e.dueAt).getTime() < Date.now();
  }

  timeOf(e: any): string {
    if (e.allDay) return 'All day';
    return new Date(e.startAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  }

  assigneesOf(e: any): any[] {
    return (e?.assignees || []).filter((a: any) => (a.role || 'assignee') === 'assignee');
  }

  initials(u: any): string {
    return `${u?.firstName?.[0] || ''}${u?.lastName?.[0] || ''}`.toUpperCase() || '?';
  }

  avatarColor(id: string): string {
    const palette = ['#6366f1', '#0ea5e9', '#14b8a6', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#22c55e'];
    let h = 0;
    for (const c of id || '') h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return palette[h % palette.length];
  }

  relDay(d: Date | string): string {
    const x = this.startOfDay(new Date(d)).getTime();
    const t = this.startOfDay(new Date()).getTime();
    const diff = Math.round((x - t) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Tomorrow';
    if (diff === -1) return 'Yesterday';
    return new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  }

  overdueBy(e: any): string {
    const days = Math.floor((Date.now() - new Date(e.dueAt).getTime()) / 86400000);
    return days >= 1 ? `${days}d overdue` : 'due today';
  }

  // ══════════════════════════════════════════════════════════
  // VITENDO
  // ══════════════════════════════════════════════════════════
  openNew(date?: Date): void {
    this.formEvent = null;
    this.formDate = date || null;
    this.showForm = true;
  }

  onCellClick(c: DayCell, ev: MouseEvent): void {
    if ((ev.target as HTMLElement).closest('.ev-chip, .ev-more, .ev-due')) return;
    this.openNew(c.date);
  }

  openEvent(e: any, ev?: MouseEvent): void {
    ev?.stopPropagation();
    this.dayPopover = null;
    this.detailId = e.id;
    this.router.navigate([], { queryParams: { event: e.id }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  closeDetail(): void {
    this.detailId = null;
    this.router.navigate([], { queryParams: { event: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  showMore(c: DayCell, ev: MouseEvent): void {
    ev.stopPropagation();
    this.dayPopover = c;
  }

  editEvent(e: any): void {
    this.formEvent = e;
    this.formDate = null;
    this.showForm = true;
  }

  onSaved(e: any): void {
    this.showForm = false;
    this.refresh();
    if (e?.id) {
      if (this.detailId === e.id) {
        // Lazimisha detail ijisasishe
        this.detailId = null;
        setTimeout(() => (this.detailId = e.id));
      } else if (!this.formEvent) {
        this.detailId = e.id;
      }
    }
  }
}
