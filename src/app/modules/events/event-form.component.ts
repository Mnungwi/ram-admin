import { AfterViewInit, Component, ElementRef, EventEmitter, Input, OnInit, Output, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import Swal from 'sweetalert2';
import { EVENT_PRIORITY_META, EVENT_TYPE_META, EventPriority, EventService, EventType } from '../../core/services/event.service';
import { PeoplePickerComponent } from './people-picker.component';

/** Fomu ya kuunda / kuhariri event (modal) */
@Component({
  selector: 'app-event-form',
  standalone: true,
  imports: [CommonModule, FormsModule, PeoplePickerComponent],
  templateUrl: './event-form.component.html',
  styleUrls: ['./event-form.component.css'],
})
export class EventFormComponent implements OnInit, AfterViewInit {
  @ViewChild('titleInput') titleInput?: ElementRef<HTMLInputElement>;
  /** Event iliyopo (kuhariri) au null (mpya) */
  @Input() event: any = null;
  /** Tarehe ya kuanzia (ukibofya siku kwenye kalenda) */
  @Input() date: Date | null = null;
  @Input() projects: any[] = [];
  @Input() defaultProjectId = '';
  @Output() saved = new EventEmitter<any>();
  @Output() closed = new EventEmitter<void>();

  readonly typeMeta: Record<string, { label: string; icon: string; color: string; soft: string }> = EVENT_TYPE_META;
  readonly types = Object.keys(EVENT_TYPE_META) as EventType[];
  readonly priorityMeta: Record<string, { label: string; color: string }> = EVENT_PRIORITY_META;
  readonly priorities = Object.keys(EVENT_PRIORITY_META) as EventPriority[];

  users: any[] = [];
  userSearch = '';
  showUserList = false;
  saving = false;

  f = {
    title: '',
    type: 'task' as EventType,
    projectId: '',
    allDay: false,
    startDate: '',
    startTime: '09:00',
    endDate: '',
    endTime: '10:00',
    hasDue: false,
    dueDate: '',
    dueTime: '17:00',
    location: '',
    priority: 'normal' as EventPriority,
    visibility: 'team',
    audience: 'all',
    description: '',
    assigneeIds: [] as string[],
    participantIds: [] as string[],
    viewerIds: [] as string[],
  };

  constructor(private svc: EventService) {}

  ngOnInit(): void {
    const e = this.event;
    if (e) {
      const s = new Date(e.startAt);
      const en = e.endAt ? new Date(e.endAt) : null;
      const du = e.dueAt ? new Date(e.dueAt) : null;
      Object.assign(this.f, {
        title: e.title,
        type: e.type,
        projectId: e.projectId || '',
        allDay: !!e.allDay,
        startDate: this.ymd(s),
        startTime: this.hm(s),
        endDate: en ? this.ymd(en) : this.ymd(s),
        endTime: en ? this.hm(en) : this.hm(new Date(s.getTime() + 3600000)),
        hasDue: !!du,
        dueDate: du ? this.ymd(du) : '',
        dueTime: du ? this.hm(du) : '17:00',
        location: e.location || '',
        priority: e.priority,
        visibility: e.visibility,
        audience: e.audience || 'all',
        description: e.description || '',
        assigneeIds: (e.assignees || []).filter((a: any) => (a.role || 'assignee') === 'assignee').map((a: any) => a.userId),
        participantIds: (e.assignees || []).filter((a: any) => a.role === 'participant').map((a: any) => a.userId),
        viewerIds: (e.assignees || []).filter((a: any) => a.role === 'viewer').map((a: any) => a.userId),
      });
    } else {
      const d = this.date || new Date();
      this.f.startDate = this.ymd(d);
      this.f.endDate = this.ymd(d);
      this.f.dueDate = this.ymd(d);
      this.f.projectId = this.defaultProjectId || '';
    }
    this.loadUsers();
  }

  /** Watumiaji + nani yuko kwenye timu ya project iliyochaguliwa */
  loadUsers(): void {
    this.svc.users(this.f.projectId || undefined).subscribe({ next: (res: any) => (this.users = res?.data?.users || []) });
  }

  onProjectChange(): void {
    this.loadUsers();
  }

  /** Wanatimu wa project (au watumiaji wote kama event ni ya jumla / timu haijasajiliwa) */
  get teamUsers(): any[] {
    const team = this.users.filter((u) => u.inTeam);
    return team.length ? team : this.users;
  }

  /** Chaguo za "Choose team members": timu + waliokwisha kuchaguliwa (hata kama si wanatimu) */
  get viewerOptions(): any[] {
    const team = this.teamUsers;
    const extra = this.users.filter((u) => this.f.viewerIds.includes(u.id) && !team.includes(u));
    return [...team, ...extra];
  }

  get teamIsRegistered(): boolean {
    return this.users.some((u) => u.inTeam);
  }

  get teamCount(): number {
    return this.users.filter((u) => u.inTeam).length;
  }

  /** Muhtasari wa nani ataona event */
  get audienceSummary(): string {
    const n = this.f.assigneeIds.length;
    const extra = n ? ` + ${n} assignee${n > 1 ? 's' : ''}` : '';
    if (this.f.visibility === 'participants') {
      const p = this.f.participantIds.length;
      return `You${extra}${p ? ` + ${p} participant${p > 1 ? 's' : ''}` : ''} only`;
    }
    if (this.f.audience === 'selected') {
      const v = this.f.viewerIds.length;
      return `You${extra} + ${v} selected team member${v !== 1 ? 's' : ''}`;
    }
    if (!this.f.projectId) return 'Everyone in the company';
    return this.teamIsRegistered ? `Whole project team (${this.teamCount} members) and project managers` : 'Everyone who can open this project';
  }

  ngAfterViewInit(): void {
    setTimeout(() => this.titleInput?.nativeElement.focus(), 50);
  }

  get isEdit(): boolean {
    return !!this.event;
  }

  private ymd(d: Date): string {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  private hm(d: Date): string {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  private combine(date: string, time: string, allDay: boolean, endOfDay = false): Date | null {
    if (!date) return null;
    const t = allDay ? (endOfDay ? '23:59' : '00:00') : time || '00:00';
    const d = new Date(`${date}T${t}:00`);
    return isNaN(d.getTime()) ? null : d;
  }

  onStartDateChange(): void {
    if (!this.f.endDate || this.f.endDate < this.f.startDate) this.f.endDate = this.f.startDate;
  }

  save(): void {
    if (!this.f.title.trim()) return void Swal.fire('Title', 'Give the event a title.', 'warning');
    const startAt = this.combine(this.f.startDate, this.f.startTime, this.f.allDay);
    if (!startAt) return void Swal.fire('Date', 'Choose when the event starts.', 'warning');
    const endAt = this.combine(this.f.endDate || this.f.startDate, this.f.endTime, this.f.allDay, true);
    if (endAt && endAt < startAt) return void Swal.fire('Date', 'The end cannot be before the start.', 'warning');
    const dueAt = this.f.hasDue ? this.combine(this.f.dueDate, this.f.dueTime, false) : null;
    if (this.f.hasDue && !dueAt) return void Swal.fire('Due date', 'Choose the due date or untick it.', 'warning');

    const payload = {
      title: this.f.title.trim(),
      type: this.f.type,
      projectId: this.f.projectId || null,
      allDay: this.f.allDay,
      startAt: startAt.toISOString(),
      endAt: endAt ? endAt.toISOString() : null,
      dueAt: dueAt ? dueAt.toISOString() : null,
      location: this.f.location.trim() || null,
      priority: this.f.priority,
      visibility: this.f.visibility,
      audience: this.f.visibility === 'team' ? this.f.audience : 'all',
      description: this.f.description.trim() || null,
      assigneeIds: this.f.assigneeIds,
      participantIds: this.f.visibility === 'participants' ? this.f.participantIds : [],
      viewerIds: this.f.visibility === 'team' && this.f.audience === 'selected' ? this.f.viewerIds : [],
    };
    if (payload.audience === 'selected' && !payload.viewerIds.length) {
      return void Swal.fire('Who can see it', 'Choose at least one team member, or switch to "Whole team".', 'warning');
    }
    this.saving = true;
    const req = this.isEdit ? this.svc.update(this.event.id, payload) : this.svc.create(payload);
    req.subscribe({
      next: (res: any) => {
        this.saving = false;
        Swal.fire({ icon: 'success', title: this.isEdit ? 'Event updated' : 'Event created', timer: 1400, showConfirmButton: false });
        this.saved.emit(res?.data?.event);
      },
      error: (err: any) => {
        this.saving = false;
        Swal.fire('Error', err?.error?.message || 'Could not save the event.', 'error');
      },
    });
  }
}
