import { Component, OnDestroy, OnInit, HostListener, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { NotificationService, AppNotification } from '../../../core/services/notification.service';

@Component({
  selector: 'app-notification-bell',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="nb-wrapper d-inline-block">
      <a href="javascript:void(0)" class="nb-toggle pl-2 pr-2" title="Notifications" (click)="toggle()">
        <i class="fa fa-bell-o" aria-hidden="true"></i>
        <span class="nb-badge" *ngIf="svc.unread() > 0">{{ svc.unread() > 99 ? '99+' : svc.unread() }}</span>
      </a>

      <div class="nb-dropdown" *ngIf="open">
        <div class="nb-head">
          <span class="nb-title">Notifications</span>
          <a href="javascript:void(0)" class="nb-mark" *ngIf="svc.unread() > 0" (click)="markAll($event)">
            Mark all read
          </a>
        </div>

        <div class="nb-list">
          <ng-container *ngIf="svc.items().length; else emptyTpl">
            <a href="javascript:void(0)" *ngFor="let n of svc.items()"
               class="nb-item" [class.unread]="!n.isRead" (click)="onClick(n)">
              <div class="nb-icon" [style.background]="iconOf(n).bg" [style.color]="iconOf(n).color">
                <i class="fa {{ iconOf(n).icon }}"></i>
                <span class="nb-dot" *ngIf="!n.isRead"></span>
              </div>
              <div class="nb-body">
                <div class="nb-item-title">{{ n.title }}</div>
                <div class="nb-item-msg" *ngIf="n.message">{{ n.message }}</div>
                <div class="nb-time">{{ timeAgo(n.createdAt) }}</div>
              </div>
            </a>
          </ng-container>
          <ng-template #emptyTpl>
            <div class="nb-empty">
              <i class="fa fa-check-circle"></i>
              <span>You're all caught up</span>
            </div>
          </ng-template>
        </div>
      </div>
    </div>

    <!-- Popups za notifications mpya -->
    <div class="nb-toasts">
      <div class="nb-toast" *ngFor="let n of svc.toasts(); trackBy: trackId" (click)="onClick(n)" (mouseenter)="svc.holdToast(n.id)" (mouseleave)="svc.releaseToast(n.id)" [style.--tc]="iconOf(n).color">
        <div class="nb-toast-icon" [style.background]="iconOf(n).bg" [style.color]="iconOf(n).color"><i class="fa {{ iconOf(n).icon }}"></i></div>
        <div class="nb-toast-body">
          <div class="nb-toast-kicker">{{ kicker(n) }}</div>
          <div class="nb-toast-title">{{ n.title }}</div>
          <div class="nb-toast-msg" *ngIf="n.message">{{ n.message }}</div>
          <div class="nb-toast-open" *ngIf="n.link">{{ n.entityType === 'event' ? 'Open event details' : 'Open' }} <i class="fa fa-arrow-right"></i></div>
        </div>
        <button class="nb-toast-x" title="Dismiss" (click)="dismiss($event, n)"><i class="fa fa-times"></i></button>
        <div class="nb-toast-bar"></div>
      </div>
    </div>
  `,
  styles: [`
    .nb-wrapper { position: relative; }
    .nb-toggle { position: relative; color: inherit; }
    .nb-badge {
      position: absolute; top: -6px; right: -2px; min-width: 16px; height: 16px;
      padding: 0 4px; border-radius: 8px; background: #ef4444; color: #fff;
      font-size: 10px; font-weight: 700; line-height: 16px; text-align: center;
    }
    .nb-dropdown {
      position: absolute; right: 0; top: 34px; width: 340px; max-width: 92vw;
      background: #fff; border: 1px solid #e5e7eb; border-radius: 10px;
      box-shadow: 0 12px 32px rgba(0,0,0,.16); z-index: 1080; overflow: hidden;
    }
    .nb-head {
      display: flex; align-items: center; justify-content: space-between;
      padding: 10px 14px; border-bottom: 1px solid #f3f4f6;
    }
    .nb-title { font-weight: 700; font-size: 13px; color: #111827; }
    .nb-mark { font-size: 12px; color: #2563eb; }
    .nb-list { max-height: 380px; overflow-y: auto; }
    .nb-item {
      display: flex; gap: 10px; padding: 11px 14px; border-bottom: 1px solid #f6f7f8;
      text-decoration: none; transition: background .12s;
    }
    .nb-item:hover { background: #f8fafc; }
    .nb-item.unread { background: #eff6ff; }
    .nb-item.unread:hover { background: #e6f0ff; }
    .nb-icon { position: relative; width: 34px; height: 34px; border-radius: 10px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; font-size: 14px; }
    .nb-dot { position: absolute; top: -2px; right: -2px; width: 9px; height: 9px; border-radius: 50%; background: #2563eb; border: 2px solid #fff; }

    .nb-toasts { position: fixed; top: 64px; right: 18px; z-index: 2000; display: flex; flex-direction: column; gap: 10px; width: 360px; max-width: calc(100vw - 24px); pointer-events: none; }
    .nb-toast { pointer-events: auto; position: relative; display: flex; gap: 12px; padding: 12px 14px 14px; background: #fff; border-radius: 14px; border-left: 4px solid var(--tc); box-shadow: 0 18px 40px rgba(15, 23, 42, .22); cursor: pointer; overflow: hidden; animation: nbIn .35s cubic-bezier(.2, .9, .3, 1.2); }
    .nb-toast:hover { box-shadow: 0 22px 50px rgba(15, 23, 42, .3); transform: translateY(-1px); }
    @keyframes nbIn { from { opacity: 0; transform: translateX(40px) scale(.96); } to { opacity: 1; transform: none; } }
    .nb-toast-icon { width: 40px; height: 40px; border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 17px; flex-shrink: 0; }
    .nb-toast-body { min-width: 0; flex: 1; }
    .nb-toast-kicker { font-size: 10.5px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--tc); }
    .nb-toast-title { font-size: 13.5px; font-weight: 700; color: #0f172a; margin-top: 1px; }
    .nb-toast-msg { font-size: 12.5px; color: #475569; margin-top: 2px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .nb-toast-open { font-size: 12px; font-weight: 700; color: var(--tc); margin-top: 6px; }
    .nb-toast-x { position: absolute; top: 8px; right: 8px; border: none; background: #f1f5f9; color: #64748b; width: 24px; height: 24px; border-radius: 8px; font-size: 11px; }
    .nb-toast-x:hover { background: #e2e8f0; color: #0f172a; }
    .nb-toast-bar { position: absolute; left: 0; bottom: 0; height: 3px; background: var(--tc); opacity: .5; animation: nbBar 12s linear forwards; }
    .nb-toast:hover .nb-toast-bar { animation-play-state: paused; }
    @keyframes nbBar { from { width: 100%; } to { width: 0; } }
    .nb-body { min-width: 0; }
    .nb-item-title { font-size: 13px; font-weight: 600; color: #111827; }
    .nb-item-msg { font-size: 12px; color: #4b5563; margin-top: 2px; }
    .nb-time { font-size: 11px; color: #9ca3af; margin-top: 3px; }
    .nb-empty {
      display: flex; flex-direction: column; align-items: center; gap: 8px;
      padding: 32px 14px; color: #9ca3af; font-size: 13px;
    }
    .nb-empty i { font-size: 22px; color: #22c55e; }
  `]
})
export class NotificationBellComponent implements OnInit, OnDestroy {
  open = false;

  constructor(
    public svc: NotificationService,
    private router: Router,
    private host: ElementRef,
  ) {}

  ngOnInit(): void {
    // Kila sekunde 30: notification mpya (k.m. event mpya) inaonekana kama popup juu.
    // Inasimama tab ikifichwa na inapunguza kasi server ikikataa (angalia NotificationService).
    this.svc.startPolling(30000);
  }

  trackId = (_: number, n: AppNotification) => n.id;

  /** Icon + rangi kwa aina ya notification */
  iconOf(n: AppNotification): { icon: string; color: string; bg: string } {
    const t = (n.entityType || n.type || '').toLowerCase();
    const title = (n.title || '').toLowerCase();
    if (t === 'event') {
      if (title.includes('meeting')) return { icon: 'fa-people-group', color: '#6366f1', bg: '#eef2ff' };
      if (title.includes('inspection')) return { icon: 'fa-clipboard-check', color: '#14b8a6', bg: '#ccfbf1' };
      if (title.includes('delivery')) return { icon: 'fa-truck', color: '#f59e0b', bg: '#fef3c7' };
      if (title.includes('deadline')) return { icon: 'fa-flag-checkered', color: '#ef4444', bg: '#fee2e2' };
      if (n.message?.includes('commented') || n.message?.includes('replied')) return { icon: 'fa-comment', color: '#0ea5e9', bg: '#e0f2fe' };
      if (n.message?.includes('action taken')) return { icon: 'fa-circle-check', color: '#16a34a', bg: '#dcfce7' };
      return { icon: 'fa-calendar-days', color: '#7c3aed', bg: '#f3e8ff' };
    }
    if (t.includes('site_fund')) return { icon: 'fa-wallet', color: '#ea580c', bg: '#ffedd5' };
    if (t.includes('letter')) return { icon: 'fa-envelope', color: '#2563eb', bg: '#dbeafe' };
    if (t.includes('invoice') || t.includes('payment')) return { icon: 'fa-file-invoice-dollar', color: '#16a34a', bg: '#dcfce7' };
    return { icon: 'fa-bell', color: '#2563eb', bg: '#eff6ff' };
  }

  kicker(n: AppNotification): string {
    if ((n.entityType || n.type) === 'event') return (n.title || '').startsWith('New ') ? 'New event' : 'Event update';
    return 'Notification';
  }

  dismiss(ev: Event, n: AppNotification): void {
    ev.stopPropagation();
    this.svc.dismissToast(n.id);
  }

  ngOnDestroy(): void {
    this.svc.stopPolling();
  }

  toggle(): void {
    this.open = !this.open;
    if (this.open) this.svc.list().subscribe();
  }

  markAll(ev: Event): void {
    ev.stopPropagation();
    this.svc.markAllRead().subscribe();
  }

  onClick(n: AppNotification): void {
    this.open = false;
    this.svc.dismissToast(n.id);
    if (!n.isRead) this.svc.markRead(n.id).subscribe();
    let link = n.link;
    if (!link && n.entityType === 'event' && n.entityId) link = `/events?event=${n.entityId}`;
    if (link) this.router.navigateByUrl(link);
  }

  timeAgo(iso: string): string {
    const d = new Date(iso).getTime();
    if (!d) return '';
    const s = Math.floor((Date.now() - d) / 1000);
    if (s < 60) return 'just now';
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    const days = Math.floor(h / 24);
    if (days < 7) return `${days}d ago`;
    return new Date(iso).toLocaleDateString();
  }

  @HostListener('document:click', ['$event'])
  onDocClick(ev: MouseEvent): void {
    if (this.open && !this.host.nativeElement.contains(ev.target)) this.open = false;
  }
}
