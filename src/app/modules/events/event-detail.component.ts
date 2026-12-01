import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { of } from 'rxjs';
import Swal from 'sweetalert2';
import {
  EVENT_PRIORITY_META,
  EVENT_STATUS_META,
  EVENT_TYPE_META,
  EventService,
  EventStatus,
  LogKind,
} from '../../core/services/event.service';
import { AttachmentService } from '../../core/services/attachment.service';
import { AuthService } from '../../core/services/auth.service';
import { AttachmentsComponent } from '../../shared/components/attachments/attachments.component';
import { AttachmentViewerComponent } from '../../shared/components/attachments/attachment-viewer.component';
import { attachmentIcon, formatFileSize } from '../../shared/components/attachments/attachment-utils';

type ComposerKind = 'comment' | 'action' | 'instruction';

/**
 * Maelezo kamili ya event (drawer): taarifa, assignees, maelekezo, viambatisho,
 * na ACTIVITY LOG — maoni (+ majibu), hatua zilizochukuliwa (na viambatisho
 * vipya au vilivyopo), maelekezo na historia ya mabadiliko.
 */
@Component({
  selector: 'app-event-detail',
  standalone: true,
  imports: [CommonModule, FormsModule, AttachmentsComponent, AttachmentViewerComponent],
  templateUrl: './event-detail.component.html',
  styleUrls: ['./event-detail.component.css'],
})
export class EventDetailComponent implements OnChanges {
  @Input() eventId!: string;
  @Output() closed = new EventEmitter<void>();
  @Output() changed = new EventEmitter<void>();
  @Output() edit = new EventEmitter<any>();

  readonly typeMeta: Record<string, { label: string; icon: string; color: string; soft: string }> = EVENT_TYPE_META;
  readonly statusMeta: Record<string, { label: string; color: string; icon: string }> = EVENT_STATUS_META;
  readonly priorityMeta: Record<string, { label: string; color: string }> = EVENT_PRIORITY_META;
  readonly statuses = Object.keys(EVENT_STATUS_META) as EventStatus[];
  readonly fileIcon = attachmentIcon;
  readonly fileSize = formatFileSize;

  loading = false;
  event: any = null;
  timeline: any[] = [];
  access: any = {};
  filter: 'all' | LogKind = 'all';
  showStatusMenu = false;

  // Composer (sehemu ya kuandika)
  kind: ComposerKind = 'comment';
  body = '';
  newFiles: File[] = [];
  linked: any[] = [];
  posting = false;

  // Majibu
  replyTo: string | null = null;
  replyBody = '';

  // Kuhariri entry
  editingId: string | null = null;
  editBody = '';

  // Picker ya viambatisho vilivyopo
  showPicker = false;
  pickerFor: 'composer' | 'reply' = 'composer';
  pickerSearch = '';
  pickerLoading = false;
  pickerItems: any[] = [];
  pickerSelected = new Set<string>();
  replyLinked: any[] = [];
  replyFiles: File[] = [];

  // Viewer
  viewerItems: any[] = [];
  viewerIndex = 0;

  constructor(
    private svc: EventService,
    private attSvc: AttachmentService,
    public auth: AuthService,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['eventId'] && this.eventId) this.load(true);
  }

  get me(): string {
    return this.auth.currentUser()?.id || '';
  }

  load(reset = false): void {
    if (reset) {
      this.event = null;
      this.loading = true;
      this.resetComposer();
    }
    this.svc.getOne(this.eventId).subscribe({
      next: (res: any) => {
        this.event = res?.data?.event;
        this.timeline = res?.data?.timeline || [];
        this.access = res?.data?.access || {};
        this.loading = false;
        if (this.kind === 'instruction' && !this.access.canManage) this.kind = 'comment';
        if (this.kind === 'action' && !this.access.canAct) this.kind = 'comment';
      },
      error: (err: any) => {
        this.loading = false;
        Swal.fire('Error', err?.error?.message || 'Could not open this event.', 'error');
        this.closed.emit();
      },
    });
  }

  // ── Watu kwa nafasi zao ──
  membersOf(role: 'assignee' | 'participant' | 'viewer'): any[] {
    return (this.event?.assignees || []).filter((a: any) => (a.role || 'assignee') === role);
  }

  /** Nani anaweza kuona event hii (maelezo mafupi) */
  get visibilityLabel(): { icon: string; text: string } {
    const e = this.event;
    if (!e) return { icon: 'fa-eye', text: '' };
    if (e.visibility === 'participants') return { icon: 'fa-user-lock', text: 'Participants only' };
    if (e.audience === 'selected') return { icon: 'fa-user-check', text: 'Selected team members' };
    return { icon: 'fa-users', text: e.projectId ? 'Whole project team' : 'Everyone' };
  }

  roleLabel(r: string | null): string {
    return ({ organiser: 'Organiser', assignee: 'Assignee', participant: 'Participant', viewer: 'Viewer' } as any)[r || ''] || '';
  }

  // ── Taarifa ──
  get meta() {
    return this.typeMeta[this.event?.type as keyof typeof EVENT_TYPE_META] || this.typeMeta.other;
  }

  get isOverdue(): boolean {
    const e = this.event;
    return !!e?.dueAt && !['completed', 'cancelled'].includes(e.status) && new Date(e.dueAt).getTime() < Date.now();
  }

  dueLabel(): string {
    if (!this.event?.dueAt) return '';
    const diff = new Date(this.event.dueAt).getTime() - Date.now();
    const days = Math.round(Math.abs(diff) / 86400000);
    const hours = Math.round(Math.abs(diff) / 3600000);
    const span = days >= 1 ? `${days} day${days > 1 ? 's' : ''}` : `${hours} hour${hours !== 1 ? 's' : ''}`;
    return diff < 0 ? `${span} overdue` : `in ${span}`;
  }

  name(u: any): string {
    return u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() : 'Someone';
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

  timeAgo(d: string): string {
    const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.floor(s / 60)} min ago`;
    if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
    if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
    return new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  assigneeStatusLabel(s: string): string {
    return ({ pending: 'Pending', acknowledged: 'Acknowledged', done: 'Done' } as any)[s] || s;
  }

  // ── Timeline ──
  readonly kindMeta: Record<string, { label: string; icon: string; color: string }> = {
    instruction: { label: 'Instruction', icon: 'fa-scroll', color: '#6366f1' },
    comment: { label: 'Comment', icon: 'fa-comment', color: '#0ea5e9' },
    action: { label: 'Action taken', icon: 'fa-circle-check', color: '#16a34a' },
    status: { label: 'Status', icon: 'fa-arrows-rotate', color: '#f59e0b' },
    system: { label: 'History', icon: 'fa-clock-rotate-left', color: '#94a3b8' },
  };

  get filtered(): any[] {
    if (this.filter === 'all') return this.timeline;
    if (this.filter === 'system') return this.timeline.filter((t) => t.kind === 'system' || t.kind === 'status');
    return this.timeline.filter((t) => t.kind === this.filter);
  }

  countOf(k: LogKind): number {
    if (k === 'system') return this.timeline.filter((t) => t.kind === 'system' || t.kind === 'status').length;
    return this.timeline.filter((t) => t.kind === k).length;
  }

  canEditLog(l: any): boolean {
    return l.userId === this.me && !['system', 'status'].includes(l.kind);
  }

  canDeleteLog(l: any): boolean {
    return !['system', 'status'].includes(l.kind) && (l.userId === this.me || this.access.canManage);
  }

  allFiles(l: any): any[] {
    return [...(l.attachments || []), ...(l.references || [])];
  }

  // ── Status / respond ──
  setStatus(s: EventStatus): void {
    this.showStatusMenu = false;
    if (s === this.event.status) return;
    Swal.fire({
      title: `Mark as ${this.statusMeta[s].label.toLowerCase()}?`,
      input: 'textarea',
      inputPlaceholder: 'Note (optional) — e.g. what was achieved',
      showCancelButton: true,
      confirmButtonText: 'Update status',
      confirmButtonColor: this.statusMeta[s].color,
    }).then((r) => {
      if (!r.isConfirmed) return;
      this.svc.setStatus(this.event.id, s, r.value || '').subscribe({
        next: () => this.afterChange('Status updated'),
        error: (err: any) => Swal.fire('Error', err?.error?.message || 'Failed.', 'error'),
      });
    });
  }

  respond(status: 'acknowledged' | 'done' | 'pending'): void {
    this.svc.respond(this.event.id, status).subscribe({
      next: () => this.afterChange(status === 'done' ? 'Marked as done' : status === 'acknowledged' ? 'Acknowledged' : 'Updated'),
      error: (err: any) => Swal.fire('Error', err?.error?.message || 'Failed.', 'error'),
    });
  }

  deleteEvent(): void {
    Swal.fire({
      title: 'Delete this event?',
      text: 'Its activity log, comments and uploaded files will be removed. Linked files stay in their original records.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      confirmButtonText: 'Delete',
    }).then((r) => {
      if (!r.isConfirmed) return;
      this.svc.delete(this.event.id).subscribe({
        next: () => {
          Swal.fire({ icon: 'success', title: 'Event deleted', timer: 1200, showConfirmButton: false });
          this.changed.emit();
          this.closed.emit();
        },
        error: (err: any) => Swal.fire('Error', err?.error?.message || 'Failed.', 'error'),
      });
    });
  }

  private afterChange(msg: string): void {
    Swal.fire({ icon: 'success', title: msg, timer: 1200, showConfirmButton: false });
    this.load();
    this.changed.emit();
  }

  // ── Composer ──
  get placeholder(): string {
    return {
      comment: 'Write a comment… (questions, updates, follow-ups)',
      action: 'Describe the action taken — what was done, results, measurements…',
      instruction: 'Give an instruction to the assignees…',
    }[this.kind];
  }

  resetComposer(): void {
    this.body = '';
    this.newFiles = [];
    this.linked = [];
    this.replyTo = null;
    this.replyBody = '';
    this.replyFiles = [];
    this.replyLinked = [];
    this.editingId = null;
  }

  onFiles(ev: Event, target: 'composer' | 'reply'): void {
    const input = ev.target as HTMLInputElement;
    const files = Array.from(input.files || []);
    const tooBig = files.find((f) => f.size > 20 * 1024 * 1024);
    if (tooBig) Swal.fire('File too large', `${tooBig.name} is larger than 20MB.`, 'warning');
    const ok = files.filter((f) => f.size <= 20 * 1024 * 1024);
    if (target === 'composer') this.newFiles = [...this.newFiles, ...ok].slice(0, 10);
    else this.replyFiles = [...this.replyFiles, ...ok].slice(0, 10);
    input.value = '';
  }

  removeNewFile(i: number, target: 'composer' | 'reply' = 'composer'): void {
    if (target === 'composer') this.newFiles.splice(i, 1);
    else this.replyFiles.splice(i, 1);
  }

  removeLinked(id: string, target: 'composer' | 'reply' = 'composer'): void {
    if (target === 'composer') this.linked = this.linked.filter((a) => a.id !== id);
    else this.replyLinked = this.replyLinked.filter((a) => a.id !== id);
  }

  post(): void {
    const files = this.newFiles;
    const linked = this.linked;
    if (!this.body.trim() && !files.length && !linked.length) return;
    if (this.kind === 'action' && !this.body.trim()) {
      return void Swal.fire('Action taken', 'Describe what was done.', 'warning');
    }
    this.submitLog({ kind: this.kind, body: this.body, files, linked }, () => {
      this.body = '';
      this.newFiles = [];
      this.linked = [];
    });
  }

  startReply(l: any): void {
    this.replyTo = l.id;
    this.replyBody = '';
    this.replyFiles = [];
    this.replyLinked = [];
  }

  postReply(parent: any): void {
    if (!this.replyBody.trim() && !this.replyFiles.length && !this.replyLinked.length) return;
    this.submitLog({ kind: 'comment', body: this.replyBody, files: this.replyFiles, linked: this.replyLinked, parentId: parent.id }, () => {
      this.replyTo = null;
      this.replyBody = '';
      this.replyFiles = [];
      this.replyLinked = [];
    });
  }

  private submitLog(d: { kind: LogKind; body: string; files: File[]; linked: any[]; parentId?: string }, done: () => void): void {
    this.posting = true;
    this.svc
      .addLog(this.event.id, {
        kind: d.kind,
        body: d.body.trim(),
        parentId: d.parentId || null,
        attachmentIds: d.linked.map((a) => a.id),
        hasFiles: d.files.length > 0,
      })
      .subscribe({
        next: (res: any) => {
          const logId = res?.data?.log?.id;
          const upload$ = logId && d.files.length ? this.attSvc.uploadFiles('event_log', logId, d.files) : of(null);
          upload$.subscribe({
            next: () => {
              this.posting = false;
              done();
              this.load();
              this.changed.emit();
            },
            error: (err: any) => {
              this.posting = false;
              done();
              this.load();
              Swal.fire('Saved, but files failed', err?.error?.message || 'Could not upload the files.', 'warning');
            },
          });
        },
        error: (err: any) => {
          this.posting = false;
          Swal.fire('Error', err?.error?.message || 'Could not save.', 'error');
        },
      });
  }

  startEdit(l: any): void {
    this.editingId = l.id;
    this.editBody = l.body || '';
  }

  saveEdit(l: any): void {
    if (!this.editBody.trim()) return;
    this.svc.updateLog(this.event.id, l.id, this.editBody.trim()).subscribe({
      next: () => {
        this.editingId = null;
        this.load();
      },
      error: (err: any) => Swal.fire('Error', err?.error?.message || 'Failed.', 'error'),
    });
  }

  deleteLog(l: any): void {
    Swal.fire({
      title: 'Delete this entry?',
      text: l.replies?.length ? `Its ${l.replies.length} repl${l.replies.length > 1 ? 'ies' : 'y'} will be removed too.` : '',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      confirmButtonText: 'Delete',
    }).then((r) => {
      if (!r.isConfirmed) return;
      this.svc.deleteLog(this.event.id, l.id).subscribe({
        next: () => this.load(),
        error: (err: any) => Swal.fire('Error', err?.error?.message || 'Failed.', 'error'),
      });
    });
  }

  // ── Picker ya viambatisho vilivyopo ──
  openPicker(target: 'composer' | 'reply'): void {
    this.pickerFor = target;
    const current = target === 'composer' ? this.linked : this.replyLinked;
    this.pickerSelected = new Set(current.map((a) => a.id));
    this.pickerSearch = '';
    this.showPicker = true;
    this.searchPicker();
  }

  searchPicker(): void {
    this.pickerLoading = true;
    this.svc.attachmentPicker({ eventId: this.event.id, search: this.pickerSearch.trim() }).subscribe({
      next: (res: any) => {
        this.pickerItems = res?.data?.attachments || [];
        this.pickerLoading = false;
      },
      error: () => {
        this.pickerItems = [];
        this.pickerLoading = false;
      },
    });
  }

  togglePick(a: any): void {
    if (this.pickerSelected.has(a.id)) this.pickerSelected.delete(a.id);
    else if (this.pickerSelected.size < 20) this.pickerSelected.add(a.id);
  }

  confirmPicker(): void {
    const chosen = this.pickerItems.filter((a) => this.pickerSelected.has(a.id));
    const current = this.pickerFor === 'composer' ? this.linked : this.replyLinked;
    const keep = current.filter((a) => this.pickerSelected.has(a.id) && !chosen.some((c) => c.id === a.id));
    const merged = [...keep, ...chosen];
    if (this.pickerFor === 'composer') this.linked = merged;
    else this.replyLinked = merged;
    this.showPicker = false;
  }

  // ── Viewer ──
  openFile(list: any[], i: number): void {
    this.viewerItems = list;
    this.viewerIndex = i;
  }
}
