import { Component, EventEmitter, Input, OnInit, Output, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../../environments/environment';
import Swal from 'sweetalert2';

interface SourceProject { id: string; name: string; code: string; status: string; startDate: string; activities: number; budgets: number; materials: number; }
interface CopyActivity { id: string; name: string; phase: string | null; startDate: string; dueDate: string; budgetAmount: number | null; existsInTarget: boolean; }
interface CopyMaterial { id: string; productId: string; name: string; code: string | null; unit: string; quantity: number; unitPrice: number; existsInTarget: boolean; }

// "Copy from another project": pick a project, tick all or some activities
// (with their budget lines) and material-budget lines, and copy them into
// this project — then edit them here as usual. Used by the Activities,
// Budget and Material Budget tabs. Backend: controllers/projectCopyController.js
@Component({
  selector: 'app-copy-plan-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="cp-backdrop" (click)="close()"></div>
    <div class="cp-wrap">
      <div class="cp-modal">
        <div class="cp-head">
          <div>
            <h6 class="mb-0 fw-bold"><i class="fa fa-copy me-2 text-primary"></i>Copy from another project</h6>
            <div class="small text-muted">Copied items become this project's own — you can edit or delete them afterwards.</div>
          </div>
          <button class="btn btn-sm btn-light" type="button" (click)="close()"><i class="fa fa-times"></i></button>
        </div>

        <div class="cp-body">
          <!-- 1. source project -->
          <label class="form-label small fw-bold">1. Copy from</label>
          @if (loadingSources()) {
            <div class="py-2"><span class="spinner-border spinner-border-sm text-primary"></span></div>
          } @else if (!sources().length) {
            <div class="alert alert-light small mb-0">No other project has activities or a material budget to copy yet.</div>
          } @else {
            <select class="form-select form-select-sm mb-3" [ngModel]="sourceId()" (ngModelChange)="pickSource($event)">
              <option value="">— choose a project —</option>
              @for (p of sources(); track p.id) {
                <option [value]="p.id">{{ p.name }} ({{ p.code }}) — {{ p.activities }} activities, {{ p.materials }} materials</option>
              }
            </select>
          }

          @if (loadingPreview()) {
            <div class="text-center py-4"><span class="spinner-border text-primary"></span></div>
          }
          @if (preview(); as pv) {
            <!-- 2. what -->
            <div class="cp-tabs mb-2">
              <button type="button" [class.active]="view() === 'activities'" (click)="view.set('activities')">
                Activities &amp; budget <span class="badge bg-primary ms-1">{{ selActs().size }}/{{ pv.activities.length }}</span>
              </button>
              <button type="button" [class.active]="view() === 'materials'" (click)="view.set('materials')">
                Material budget <span class="badge bg-primary ms-1">{{ selMats().size }}/{{ pv.materials.length }}</span>
              </button>
            </div>

            <div class="d-flex flex-wrap gap-2 align-items-center mb-2">
              <input class="form-control form-control-sm" style="max-width:260px" placeholder="Filter…" [ngModel]="filter()" (ngModelChange)="filter.set($event)">
              <button class="btn btn-sm btn-outline-primary" type="button" (click)="selectAll(true)">Select all</button>
              <button class="btn btn-sm btn-outline-secondary" type="button" (click)="selectAll(false)">Clear</button>
              @if (view() === 'activities') {
                <div class="form-check ms-2">
                  <input class="form-check-input" type="checkbox" id="cpBud" [ngModel]="includeBudgets()" (ngModelChange)="includeBudgets.set($event)">
                  <label class="form-check-label small" for="cpBud">Include each activity's budget</label>
                </div>
              }
            </div>

            <div class="cp-list">
              @if (view() === 'activities') {
                <table class="table table-sm table-hover align-middle mb-0">
                  <thead class="table-light"><tr><th style="width:32px"></th><th>Activity</th><th>Phase</th><th>Dates (in {{ pv.source.code || pv.source.name }})</th><th class="text-end">Budget</th></tr></thead>
                  <tbody>
                    @for (a of shownActs(); track a.id) {
                      <tr (click)="toggle('a', a.id)" class="cp-row">
                        <td><input type="checkbox" class="form-check-input" [checked]="selActs().has(a.id)" (click)="$event.stopPropagation(); toggle('a', a.id)"></td>
                        <td>{{ a.name }} @if (a.existsInTarget) { <span class="badge bg-warning text-dark ms-1">already here</span> }</td>
                        <td class="small">{{ a.phase || '—' }}</td>
                        <td class="small text-nowrap">{{ a.startDate | date:'dd MMM yy' }} → {{ a.dueDate | date:'dd MMM yy' }}</td>
                        <td class="text-end small">{{ a.budgetAmount !== null ? (a.budgetAmount | number:'1.0-0') : '—' }}</td>
                      </tr>
                    } @empty { <tr><td colspan="5" class="text-center text-muted py-3">No activities.</td></tr> }
                  </tbody>
                </table>
              } @else {
                <table class="table table-sm table-hover align-middle mb-0">
                  <thead class="table-light"><tr><th style="width:32px"></th><th>Material</th><th class="text-end">Quantity</th><th class="text-end">Unit price</th><th class="text-end">Amount</th></tr></thead>
                  <tbody>
                    @for (m of shownMats(); track m.id) {
                      <tr (click)="toggle('m', m.id)" class="cp-row">
                        <td><input type="checkbox" class="form-check-input" [checked]="selMats().has(m.id)" (click)="$event.stopPropagation(); toggle('m', m.id)"></td>
                        <td>{{ m.name }} @if (m.existsInTarget) { <span class="badge bg-warning text-dark ms-1">already here</span> }</td>
                        <td class="text-end small text-nowrap">{{ m.quantity | number:'1.0-2' }} {{ m.unit }}</td>
                        <td class="text-end small">{{ m.unitPrice | number:'1.0-0' }}</td>
                        <td class="text-end small">{{ m.quantity * m.unitPrice | number:'1.0-0' }}</td>
                      </tr>
                    } @empty { <tr><td colspan="5" class="text-center text-muted py-3">No material budget lines.</td></tr> }
                  </tbody>
                </table>
              }
            </div>

            <!-- 3. options -->
            <div class="row g-2 mt-3">
              <div class="col-md-6">
                <label class="form-label small fw-bold">Activity dates</label>
                <select class="form-select form-select-sm" [ngModel]="dates()" (ngModelChange)="dates.set($event)">
                  <option value="shift">Move to this project's start ({{ pv.target.startDate ? (pv.target.startDate | date:'dd MMM yyyy') : 'today' }})</option>
                  <option value="keep">Keep the same dates</option>
                </select>
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-bold">If it already exists here</label>
                <select class="form-select form-select-sm" [ngModel]="existing()" (ngModelChange)="existing.set($event)">
                  <option value="skip">Skip it (keep this project's version)</option>
                  <option value="replace">Replace it with the copied values</option>
                </select>
              </div>
            </div>
          }
        </div>

        <div class="cp-foot">
          <span class="small text-muted me-auto">
            @if (preview()) { {{ selActs().size }} activit{{ selActs().size === 1 ? 'y' : 'ies' }}@if (includeBudgets() && selActs().size) { (with budget)}, {{ selMats().size }} material line{{ selMats().size === 1 ? '' : 's' }} selected }
          </span>
          <button class="btn btn-sm btn-outline-secondary" type="button" (click)="close()">Cancel</button>
          <button class="btn btn-sm btn-primary" type="button" [disabled]="copying() || !preview() || (!selActs().size && !selMats().size)" (click)="copy()">
            @if (copying()) { <span class="spinner-border spinner-border-sm me-1"></span> } <i class="fa fa-copy me-1"></i>Copy into this project
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .cp-backdrop { position: fixed; inset: 0; background: rgba(15,23,42,.55); z-index: 1050; backdrop-filter: blur(2px); }
    .cp-wrap { position: fixed; inset: 0; z-index: 1051; display: flex; align-items: center; justify-content: center; padding: 16px; pointer-events: none; }
    .cp-modal { pointer-events: auto; background: #fff; border-radius: 14px; width: min(900px, 100%); max-height: 92vh; display: flex; flex-direction: column; box-shadow: 0 20px 50px rgba(0,0,0,.25); }
    .cp-head, .cp-foot { padding: 14px 18px; display: flex; align-items: center; gap: 8px; }
    .cp-head { justify-content: space-between; border-bottom: 1px solid #e5e7eb; }
    .cp-foot { border-top: 1px solid #e5e7eb; }
    .cp-body { padding: 16px 18px; overflow: auto; }
    .cp-list { max-height: 42vh; overflow: auto; border: 1px solid #e5e7eb; border-radius: 8px; }
    .cp-row { cursor: pointer; }
    /* the theme positions .form-check-input absolutely (Bootstrap 4) — keep them inside their cell */
    .cp-modal input[type=checkbox] { position: static !important; margin: 0 6px 0 0 !important; width: 16px; height: 16px; vertical-align: middle; }
    .cp-modal .form-check { padding-left: 0; display: flex; align-items: center; }
    .cp-tabs { display: flex; gap: 6px; }
    .cp-tabs button { border: 1px solid #e5e7eb; background: #f9fafb; border-radius: 8px; padding: 6px 12px; font-size: 13px; font-weight: 600; }
    .cp-tabs button.active { background: #eef2ff; border-color: #6366f1; color: #3730a3; }
  `],
})
export class CopyPlanDialogComponent implements OnInit {
  @Input({ required: true }) projectId!: string;
  /** which list is shown first */
  @Input() start: 'activities' | 'materials' = 'activities';
  @Output() closed = new EventEmitter<boolean>(); // true = something was copied

  sources = signal<SourceProject[]>([]);
  loadingSources = signal(true);
  sourceId = signal('');
  preview = signal<{ source: any; target: any; activities: CopyActivity[]; materials: CopyMaterial[] } | null>(null);
  loadingPreview = signal(false);
  view = signal<'activities' | 'materials'>('activities');
  filter = signal('');
  selActs = signal(new Set<string>());
  selMats = signal(new Set<string>());
  includeBudgets = signal(true);
  dates = signal<'shift' | 'keep'>('shift');
  existing = signal<'skip' | 'replace'>('skip');
  copying = signal(false);

  shownActs = computed(() => {
    const q = this.filter().trim().toLowerCase();
    const list = this.preview()?.activities || [];
    return q ? list.filter((a) => a.name.toLowerCase().includes(q) || (a.phase || '').toLowerCase().includes(q)) : list;
  });
  shownMats = computed(() => {
    const q = this.filter().trim().toLowerCase();
    const list = this.preview()?.materials || [];
    return q ? list.filter((m) => m.name.toLowerCase().includes(q) || (m.code || '').toLowerCase().includes(q)) : list;
  });

  private get api(): string { return `${environment.apiUrl}/projects/${this.projectId}/copy`; }

  constructor(private http: HttpClient) {}

  ngOnInit(): void {
    this.view.set(this.start);
    this.http.get<any>(`${this.api}/sources`).subscribe({
      next: (r) => { this.sources.set(r?.data?.projects || []); this.loadingSources.set(false); },
      error: () => this.loadingSources.set(false),
    });
  }

  pickSource(id: string): void {
    this.sourceId.set(id);
    this.preview.set(null);
    this.selActs.set(new Set());
    this.selMats.set(new Set());
    if (!id) return;
    this.loadingPreview.set(true);
    this.http.get<any>(`${this.api}/from/${id}`).subscribe({
      next: (r) => {
        const pv = r?.data;
        this.preview.set(pv);
        // start with everything that is not already here, for the list the user opened from
        if (this.start === 'activities') this.selActs.set(new Set(pv.activities.filter((a: CopyActivity) => !a.existsInTarget).map((a: CopyActivity) => a.id)));
        else this.selMats.set(new Set(pv.materials.filter((m: CopyMaterial) => !m.existsInTarget).map((m: CopyMaterial) => m.id)));
        this.loadingPreview.set(false);
      },
      error: (e) => { this.loadingPreview.set(false); Swal.fire('Error', e?.error?.message || 'Could not load that project', 'error'); },
    });
  }

  toggle(kind: 'a' | 'm', id: string): void {
    const sig = kind === 'a' ? this.selActs : this.selMats;
    const next = new Set(sig());
    next.has(id) ? next.delete(id) : next.add(id);
    sig.set(next);
  }

  /** (un)select everything currently shown (respects the filter) */
  selectAll(on: boolean): void {
    if (this.view() === 'activities') {
      const next = new Set(this.selActs());
      this.shownActs().forEach((a) => (on ? next.add(a.id) : next.delete(a.id)));
      this.selActs.set(next);
    } else {
      const next = new Set(this.selMats());
      this.shownMats().forEach((m) => (on ? next.add(m.id) : next.delete(m.id)));
      this.selMats.set(next);
    }
  }

  copy(): void {
    this.copying.set(true);
    this.http.post<any>(`${this.api}/from/${this.sourceId()}`, {
      activityIds: [...this.selActs()],
      includeBudgets: this.includeBudgets(),
      materialIds: [...this.selMats()],
      dates: this.dates(),
      existing: this.existing(),
    }).subscribe({
      next: (r) => {
        this.copying.set(false);
        Swal.fire({ icon: 'success', title: 'Copied', text: r?.message || 'Done.', confirmButtonText: 'OK' });
        this.closed.emit(true);
      },
      error: (e) => { this.copying.set(false); Swal.fire('Error', e?.error?.message || 'Copy failed', 'error'); },
    });
  }

  close(): void { this.closed.emit(false); }
}
