import { Injectable, signal } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  message?: string | null;
  link?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  isRead: boolean;
  readAt?: string | null;
  createdAt: string;
}

interface ListResponse {
  success: boolean;
  data: { notifications: AppNotification[]; unreadCount: number };
}

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private base = `${environment.apiUrl}/notifications`;

  /** Latest fetched list + unread count, shared with the bell component. */
  readonly items = signal<AppNotification[]>([]);
  readonly unread = signal(0);

  private pollHandle: any = null;

  /** Popups ("toasts") za notifications mpya zilizofika tangu ukurasa ufunguliwe */
  readonly toasts = signal<AppNotification[]>([]);
  private seen = new Set<string>();
  private primed = false;
  private lastCount = -1;

  constructor(private http: HttpClient) {}

  list(unreadOnly = false, limit = 20): Observable<ListResponse> {
    let p = new HttpParams().set('limit', String(limit));
    if (unreadOnly) p = p.set('unreadOnly', 'true');
    return this.http.get<ListResponse>(this.base, { params: p }).pipe(
      tap((res) => {
        if (res?.success) {
          this.items.set(res.data.notifications || []);
          this.unread.set(res.data.unreadCount || 0);
        }
      }),
    );
  }

  refreshCount(): void {
    this.http
      .get<{ success: boolean; data: { count: number } }>(`${this.base}/unread-count`)
      .subscribe({
        next: (r) => {
          if (!r?.success) return;
          const count = r.data.count || 0;
          this.unread.set(count);
          // Idadi ikiongezeka → leta za hivi karibuni na uonyeshe popup kwa mpya tu
          if (count > this.lastCount || !this.primed) this.checkNew();
          this.lastCount = count;
        },
      });
  }

  /** Leta unread za karibuni; mara ya kwanza zinawekwa kama "zimeonekana" (hakuna popup) */
  private checkNew(): void {
    const p = new HttpParams().set('limit', '10').set('unreadOnly', 'true');
    this.http.get<ListResponse>(this.base, { params: p }).subscribe({
      next: (res) => {
        const list = res?.data?.notifications || [];
        if (!this.primed) {
          list.forEach((n) => this.seen.add(n.id));
          this.primed = true;
          return;
        }
        const fresh = list.filter((n) => !this.seen.has(n.id) && !n.isRead);
        fresh.forEach((n) => this.seen.add(n.id));
        if (fresh.length) {
          this.toasts.update((t) => [...fresh.slice(0, 3), ...t].slice(0, 4));
          for (const n of fresh.slice(0, 3)) this.autoDismiss(n.id, 12000);
        }
      },
    });
  }

  private held = new Set<string>();

  /** Funga popup baada ya muda — isipokuwa mtumiaji ameweka mouse juu yake */
  private autoDismiss(id: string, ms: number): void {
    setTimeout(() => (this.held.has(id) ? this.autoDismiss(id, 3000) : this.dismissToast(id)), ms);
  }

  holdToast(id: string): void {
    this.held.add(id);
  }

  releaseToast(id: string): void {
    this.held.delete(id);
  }

  dismissToast(id: string): void {
    this.held.delete(id);
    this.toasts.update((t) => t.filter((n) => n.id !== id));
  }

  markRead(id: string): Observable<any> {
    return this.http.patch(`${this.base}/${id}/read`, {}).pipe(
      tap(() => {
        this.items.update((list) =>
          list.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
        );
        this.unread.update((c) => Math.max(0, c - 1));
        this.lastCount = Math.max(0, this.lastCount - 1);
        this.dismissToast(id);
      }),
    );
  }

  markAllRead(): Observable<any> {
    return this.http.post(`${this.base}/read-all`, {}).pipe(
      tap(() => {
        this.items.update((list) => list.map((n) => ({ ...n, isRead: true })));
        this.unread.set(0);
        this.lastCount = 0;
        this.toasts.set([]);
      }),
    );
  }

  /** Poll the unread count every `ms` while the app is open. Safe to call twice. */
  startPolling(ms = 60000): void {
    if (this.pollHandle) return;
    this.refreshCount();
    this.pollHandle = setInterval(() => this.refreshCount(), ms);
  }

  stopPolling(): void {
    if (this.pollHandle) {
      clearInterval(this.pollHandle);
      this.pollHandle = null;
    }
  }
}
