import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import Swal from 'sweetalert2';

interface WfStep {
  action: string; label: string; optional: boolean; ownerStep: boolean;
  defaultPermission: string; defaultNotOwner: boolean;
  permission: string; notOwner: boolean; enabled: boolean; customised: boolean;
}
interface WfLevel {
  id?: string; kind?: string; name: string; permission: string;
  minAmount: number | string | null; sortOrder: number; active?: boolean;
}
interface WfDocument {
  kind: string; label: string; hasAmount: boolean; supportsLevels: boolean;
  steps: WfStep[]; levels: WfLevel[];
}

// Administration → Workflow Settings. Per document type: who performs each
// step (permission), whether the creator may do it himself, optional steps,
// and extra approval levels (optionally from an amount up). Stored in the
// DB — backend/src/models/workflowSetting.model.js, applied by
// backend/src/utils/workflow.js. The steps' order stays as built.
@Component({
  selector: 'app-workflow-settings',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="page-header">
      <div>
        <h1 class="page-title">Workflow Settings</h1>
        <p class="page-subtitle">Who performs each step of requisitions, LPOs, payments, invoices, site fund requests and letters — and extra approval levels. Applied instantly, no code changes.</p>
      </div>
    </div>

    @if (loading()) {
      <div class="d-flex justify-content-center py-5"><div class="spinner-border text-primary"></div></div>
    } @else {
      <ul class="nav nav-tabs mb-3 flex-nowrap overflow-auto">
        @for (d of documents(); track d.kind) {
          <li class="nav-item">
            <button type="button" class="nav-link text-nowrap" [class.active]="d.kind === activeKind()" (click)="activeKind.set(d.kind)">
              {{ d.label }}
              @if (customCount(d)) { <span class="badge bg-primary ms-1">{{ customCount(d) }}</span> }
            </button>
          </li>
        }
      </ul>

      @if (active(); as d) {
        <!-- STEPS -->
        <div class="card mb-3">
          <div class="card-header d-flex justify-content-between align-items-center flex-wrap gap-2">
            <h6 class="fw-600 mb-0">Steps — {{ d.label }}</h6>
            <div class="d-flex gap-2">
              <button class="btn btn-outline-secondary btn-sm" type="button" (click)="resetSteps(d)">Reset to defaults</button>
              <button class="btn btn-primary btn-sm" type="button" [disabled]="saving()" (click)="saveSteps(d)">
                @if (saving()) { <span class="spinner-border spinner-border-sm me-1"></span> } Save steps
              </button>
            </div>
          </div>
          <div class="card-body p-0">
            <div class="table-responsive">
              <table class="table align-middle mb-0">
                <thead class="table-light">
                  <tr>
                    <th style="width:44px">#</th>
                    <th>Step</th>
                    <th style="min-width:240px">Performed by (permission)</th>
                    <th class="text-center">Creator may NOT do it</th>
                    <th class="text-center">Active</th>
                  </tr>
                </thead>
                <tbody>
                  @for (s of d.steps; track s.action; let i = $index) {
                    <tr [class.text-muted]="!s.enabled">
                      <td>{{ i + 1 }}</td>
                      <td>
                        <div class="fw-600">{{ s.label }}</div>
                        @if (s.ownerStep) { <div class="small text-muted">Done by the document's creator</div> }
                        @if (s.optional) { <div class="small text-muted">Optional step</div> }
                      </td>
                      <td>
                        <select class="form-select form-select-sm" [(ngModel)]="s.permission" [disabled]="!s.enabled">
                          @for (p of permissions(); track p.name) {
                            <option [value]="p.name">{{ p.name }}{{ p.name === s.defaultPermission ? ' (default)' : '' }}</option>
                          }
                        </select>
                        @if (s.permission !== s.defaultPermission) {
                          <div class="small text-warning mt-1">Changed — default is {{ s.defaultPermission }}</div>
                        }
                      </td>
                      <td class="text-center">
                        @if (s.ownerStep) { <span class="text-muted small">—</span> }
                        @else {
                          <div class="form-check form-switch d-inline-block">
                            <input class="form-check-input" type="checkbox" [(ngModel)]="s.notOwner" [disabled]="!s.enabled">
                          </div>
                        }
                      </td>
                      <td class="text-center">
                        @if (s.optional) {
                          <div class="form-check form-switch d-inline-block">
                            <input class="form-check-input" type="checkbox" [(ngModel)]="s.enabled">
                          </div>
                        } @else { <i class="bi bi-check-lg text-success"></i> }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
          <div class="card-footer small text-muted">
            Users get a permission through their role (Administration → Roles). Admin and Super Admin can perform every step.
            A switched-off step is skipped: the next step takes over its status.
          </div>
        </div>

        <!-- APPROVAL LEVELS -->
        @if (d.supportsLevels) {
          <div class="card mb-3">
            <div class="card-header d-flex justify-content-between align-items-center flex-wrap gap-2">
              <h6 class="fw-600 mb-0">Extra approval levels — {{ d.label }}</h6>
              <button class="btn btn-outline-primary btn-sm" type="button" (click)="newLevel(d)"><i class="bi bi-plus-lg"></i> Add level</button>
            </div>
            <div class="card-body">
              <p class="small text-muted">
                After the normal <b>Approve</b> step, the {{ d.label }} also needs these approvals, in order, before it becomes Approved.
                The same person cannot approve two levels of one document.
              </p>
              <div class="chain mb-3">
                <span class="chain-step">1. Approval <small>({{ approvePerm(d) }})</small></span>
                @for (l of d.levels; track l.id; let i = $index) {
                  <i class="bi bi-arrow-right text-muted"></i>
                  <span class="chain-step" [class.inactive]="l.active === false">
                    {{ i + 2 }}. {{ l.name }}
                    @if (d.hasAmount && hasMin(l)) { <small>(from {{ amount(l) | number }})</small> }
                  </span>
                }
              </div>

              @if (!d.levels.length && !editing()) {
                <div class="text-muted small">No extra levels — one approval is enough.</div>
              }

              @for (l of d.levels; track l.id) {
                @if (editing()?.id !== l.id) {
                  <div class="level-row">
                    <div class="flex-grow-1">
                      <div class="fw-600">{{ l.name }} @if (l.active === false) { <span class="badge bg-secondary ms-1">Off</span> }</div>
                      <div class="small text-muted">
                        Approver: {{ l.permission }}
                        @if (d.hasAmount) { · @if (hasMin(l)) { from {{ amount(l) | number }} } @else { every amount } }
                        · order {{ l.sortOrder }}
                      </div>
                    </div>
                    <button class="btn btn-sm btn-outline-secondary" type="button" (click)="editLevel(l)"><i class="bi bi-pencil"></i></button>
                    <button class="btn btn-sm btn-outline-danger" type="button" (click)="deleteLevel(l)"><i class="bi bi-trash"></i></button>
                  </div>
                }
              }

              @if (editing(); as e) {
                <div class="level-form">
                  <div class="row g-2 align-items-end">
                    <div class="col-md-4">
                      <label class="form-label small fw-bold">Level name</label>
                      <input class="form-control form-control-sm" [(ngModel)]="e.name" placeholder="e.g. Director approval">
                    </div>
                    <div class="col-md-4">
                      <label class="form-label small fw-bold">Approver (permission)</label>
                      <select class="form-select form-select-sm" [(ngModel)]="e.permission">
                        <option value="">— choose —</option>
                        @for (p of permissions(); track p.name) { <option [value]="p.name">{{ p.name }}</option> }
                      </select>
                    </div>
                    @if (d.hasAmount) {
                      <div class="col-md-2">
                        <label class="form-label small fw-bold">From amount</label>
                        <input type="number" min="0" class="form-control form-control-sm" [(ngModel)]="e.minAmount" placeholder="every amount">
                      </div>
                    }
                    <div class="col-md-1">
                      <label class="form-label small fw-bold">Order</label>
                      <input type="number" class="form-control form-control-sm" [(ngModel)]="e.sortOrder">
                    </div>
                    <div class="col-md-1">
                      <div class="form-check form-switch">
                        <input class="form-check-input" type="checkbox" [(ngModel)]="e.active" id="lvActive">
                        <label class="form-check-label small" for="lvActive">On</label>
                      </div>
                    </div>
                  </div>
                  <div class="d-flex gap-2 mt-2">
                    <button class="btn btn-primary btn-sm" type="button" [disabled]="saving()" (click)="saveLevel(d, e)">Save level</button>
                    <button class="btn btn-outline-secondary btn-sm" type="button" (click)="editing.set(null)">Cancel</button>
                  </div>
                  <div class="small text-muted mt-2">
                    Tip: create a role (e.g. "Director") in Administration → Roles, give it a permission, and choose that permission here.
                  </div>
                </div>
              }
            </div>
          </div>
        }
      }
    }
  `,
  styles: [`
    .fw-600 { font-weight: 600; }
    .chain { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .chain-step { background: #eef2ff; color: #3730a3; border-radius: 999px; padding: 4px 12px; font-size: 13px; font-weight: 600; }
    .chain-step small { font-weight: 400; opacity: .8; }
    .chain-step.inactive { background: #f3f4f6; color: #9ca3af; text-decoration: line-through; }
    .level-row { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border: 1px solid #e5e7eb; border-radius: 8px; margin-bottom: 8px; }
    .level-form { border: 1px dashed #c7d2fe; background: #f8faff; border-radius: 8px; padding: 12px; margin-top: 8px; }
  `],
})
export class WorkflowSettingsComponent implements OnInit {
  private api = `${environment.apiUrl}/workflow-settings`;
  loading = signal(true);
  saving = signal(false);
  documents = signal<WfDocument[]>([]);
  permissions = signal<{ name: string; description?: string }[]>([]);
  activeKind = signal('requisition');
  editing = signal<WfLevel | null>(null);

  constructor(private http: HttpClient) {}

  ngOnInit(): void { this.load(); }

  active(): WfDocument | undefined {
    return this.documents().find((d) => d.kind === this.activeKind());
  }

  customCount(d: WfDocument): number {
    return d.steps.filter((s) => s.customised).length + d.levels.length;
  }

  hasMin(l: WfLevel): boolean { return l.minAmount !== null && l.minAmount !== undefined && l.minAmount !== ''; }
  amount(l: WfLevel): number { return Number(l.minAmount) || 0; }

  approvePerm(d: WfDocument): string {
    return d.steps.find((s) => s.action === 'approve')?.permission || '';
  }

  private apply(data: any): void {
    this.documents.set(data?.documents || []);
    this.permissions.set(data?.permissions || []);
  }

  load(): void {
    this.loading.set(true);
    this.http.get<any>(this.api).subscribe({
      next: (r) => { this.apply(r.data); this.loading.set(false); },
      error: (e) => { this.loading.set(false); Swal.fire('Error', e?.error?.message || 'Could not load workflow settings', 'error'); },
    });
  }

  resetSteps(d: WfDocument): void {
    for (const s of d.steps) { s.permission = s.defaultPermission; s.notOwner = s.defaultNotOwner; s.enabled = true; }
  }

  saveSteps(d: WfDocument): void {
    this.saving.set(true);
    const steps = d.steps.map((s) => ({ kind: d.kind, action: s.action, permission: s.permission, notOwner: s.notOwner, enabled: s.enabled }));
    this.http.put<any>(`${this.api}/steps`, { steps }).subscribe({
      next: (r) => {
        this.saving.set(false);
        this.apply(r.data);
        Swal.fire({ icon: 'success', title: 'Saved', text: `${d.label} steps updated.`, timer: 1500, showConfirmButton: false });
      },
      error: (e) => { this.saving.set(false); Swal.fire('Error', e?.error?.message || 'Could not save', 'error'); },
    });
  }

  newLevel(d: WfDocument): void {
    const next = d.levels.reduce((m, l) => Math.max(m, Number(l.sortOrder) || 0), 0) + 1;
    this.editing.set({ name: '', permission: '', minAmount: null, sortOrder: next, active: true });
  }

  editLevel(l: WfLevel): void {
    this.editing.set({ ...l });
  }

  saveLevel(d: WfDocument, e: WfLevel): void {
    if (!e.name?.trim() || !e.permission) {
      Swal.fire('Missing details', 'Give the level a name and choose who approves it.', 'warning');
      return;
    }
    this.saving.set(true);
    const body = { kind: d.kind, name: e.name, permission: e.permission, minAmount: e.minAmount === '' ? null : e.minAmount, sortOrder: e.sortOrder, active: e.active !== false };
    const req = e.id ? this.http.put<any>(`${this.api}/levels/${e.id}`, body) : this.http.post<any>(`${this.api}/levels`, body);
    req.subscribe({
      next: () => { this.saving.set(false); this.editing.set(null); this.load(); },
      error: (err) => { this.saving.set(false); Swal.fire('Error', err?.error?.message || 'Could not save the level', 'error'); },
    });
  }

  deleteLevel(l: WfLevel): void {
    Swal.fire({
      icon: 'warning', title: `Remove "${l.name}"?`,
      text: 'Documents waiting at this level will no longer need it.',
      showCancelButton: true, confirmButtonText: 'Remove', confirmButtonColor: '#dc3545',
    }).then((res) => {
      if (!res.isConfirmed) return;
      this.http.delete<any>(`${this.api}/levels/${l.id}`).subscribe({
        next: () => this.load(),
        error: (e) => Swal.fire('Error', e?.error?.message || 'Could not remove', 'error'),
      });
    });
  }
}
