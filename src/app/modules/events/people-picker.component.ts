import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

/** Kuchagua watu (chips + utafutaji) — assignees, participants, wanatimu wanaoruhusiwa kuona */
@Component({
  selector: 'app-people-picker',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
<div class="pp" [style.--pc]="color">
  @for (u of selectedUsers; track u.id) {
    <span class="pp-chip">
      <span class="pp-av" [style.background]="color">{{ initials(u) }}</span>{{ u.firstName }} {{ u.lastName }}
      @if (u.teamRole) { <small>{{ u.teamRole }}</small> }
      <button type="button" (click)="remove(u.id)" title="Remove"><i class="fa fa-xmark"></i></button>
    </span>
  }
  <div class="pp-input">
    <input [(ngModel)]="q" (focus)="open = true" (blur)="closeSoon()" [placeholder]="selected.length ? 'Add more…' : placeholder">
    @if (open && filtered.length) {
      <div class="pp-list">
        @if (users.length > 1 && !q) {
          <button type="button" class="pp-all" (mousedown)="addAll()"><i class="fa fa-users me-1"></i>Add all {{ filtered.length }}</button>
        }
        @for (u of filtered; track u.id) {
          <button type="button" (mousedown)="add(u)">
            <span class="pp-av" [style.background]="color">{{ initials(u) }}</span>
            <span><b>{{ u.firstName }} {{ u.lastName }}</b><small>{{ u.teamRole || u.jobTitle || u.email }}</small></span>
          </button>
        }
      </div>
    }
  </div>
</div>`,
  styles: [`
    .pp { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; border: 1.5px solid #e2e8f0; border-radius: 12px; padding: 6px; min-height: 44px; background: #fff; }
    .pp:focus-within { border-color: var(--pc); }
    .pp-chip { display: inline-flex; align-items: center; gap: 6px; background: color-mix(in srgb, var(--pc) 12%, #fff); color: #1e293b; border-radius: 30px; padding: 3px 6px 3px 3px; font-size: 12.5px; font-weight: 500; }
    .pp-chip small { color: #64748b; font-size: 11px; }
    .pp-chip button { border: none; background: transparent; color: var(--pc); padding: 0 4px; }
    .pp-av { width: 24px; height: 24px; border-radius: 50%; color: #fff; font-size: 10px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .pp-input { position: relative; flex: 1; min-width: 180px; }
    .pp-input input { width: 100%; border: none; outline: none; font-size: 13px; padding: 6px; background: transparent; }
    .pp-list { position: absolute; top: 100%; left: 0; right: 0; z-index: 6; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; box-shadow: 0 14px 30px rgba(15, 23, 42, .15); max-height: 240px; overflow-y: auto; padding: 4px; margin-top: 4px; }
    .pp-list button { display: flex; align-items: center; gap: 10px; width: 100%; border: none; background: none; padding: 7px 8px; border-radius: 8px; text-align: left; }
    .pp-list button:hover { background: #f1f5f9; }
    .pp-list b { display: block; font-size: 13px; font-weight: 600; color: #0f172a; }
    .pp-list small { display: block; font-size: 11px; color: #64748b; }
    .pp-list .pp-all { font-size: 12.5px; font-weight: 600; color: var(--pc); border-bottom: 1px dashed #e2e8f0; border-radius: 8px 8px 0 0; }
  `],
})
export class PeoplePickerComponent {
  @Input() users: any[] = [];
  @Input() selected: string[] = [];
  @Input() placeholder = 'Search people…';
  @Input() color = '#6366f1';
  @Output() selectedChange = new EventEmitter<string[]>();

  q = '';
  open = false;

  get selectedUsers(): any[] {
    return this.selected.map((id) => this.users.find((u) => u.id === id)).filter(Boolean);
  }

  get filtered(): any[] {
    const q = this.q.trim().toLowerCase();
    return this.users
      .filter((u) => !this.selected.includes(u.id))
      .filter((u) => !q || `${u.firstName} ${u.lastName} ${u.email} ${u.jobTitle || ''} ${u.teamRole || ''}`.toLowerCase().includes(q))
      .slice(0, 40);
  }

  add(u: any): void {
    this.selected = [...this.selected, u.id];
    this.q = '';
    this.selectedChange.emit(this.selected);
  }

  addAll(): void {
    this.selected = [...this.selected, ...this.filtered.map((u) => u.id)];
    this.selectedChange.emit(this.selected);
  }

  remove(id: string): void {
    this.selected = this.selected.filter((x) => x !== id);
    this.selectedChange.emit(this.selected);
  }

  initials(u: any): string {
    return `${u?.firstName?.[0] || ''}${u?.lastName?.[0] || ''}`.toUpperCase() || '?';
  }

  closeSoon(): void {
    setTimeout(() => (this.open = false), 180);
  }
}
