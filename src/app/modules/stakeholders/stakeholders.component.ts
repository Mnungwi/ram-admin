import { Component, OnInit, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/services/auth.service';
import Swal from 'sweetalert2';

interface SType { id: string; name: string; description?: string; color?: string; isActive?: boolean; order?: number; }
interface Stakeholder {
  id: string; name: string; organization?: string; jobTitle?: string; email?: string; phone?: string;
  address?: string; city?: string; country?: string; stakeholderTypeId?: string | null; notes?: string;
  isActive?: boolean; defaultType?: { id: string; name: string; color?: string } | null;
}

// Administration → Stakeholders: the company-wide directory of stakeholders
// (consultants, clients' reps, authorities…) and their types. Projects pick
// from this directory in Project → Settings → Stakeholders.
@Component({
  selector: 'app-stakeholders',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="page-header">
      <div>
        <h1 class="page-title">Stakeholders</h1>
        <p class="page-subtitle">The directory projects choose their stakeholders from (Project → Settings → Stakeholders).</p>
      </div>
    </div>

    <ul class="nav nav-tabs mb-3">
      <li class="nav-item"><button type="button" class="nav-link" [class.active]="tab() === 'people'" (click)="tab.set('people')">
        <i class="fa fa-users me-1"></i>Stakeholders <span class="badge bg-secondary ms-1">{{ people().length }}</span></button></li>
      <li class="nav-item"><button type="button" class="nav-link" [class.active]="tab() === 'types'" (click)="tab.set('types')">
        <i class="fa fa-tags me-1"></i>Types <span class="badge bg-secondary ms-1">{{ types().length }}</span></button></li>
    </ul>

    @if (tab() === 'people') {
      <div class="d-flex flex-wrap gap-2 mb-3 align-items-center">
        <input class="form-control form-control-sm" style="max-width:260px" placeholder="Search name, organization, email…" [ngModel]="search()" (ngModelChange)="search.set($event)">
        <select class="form-select form-select-sm w-auto" [ngModel]="typeFilter()" (ngModelChange)="typeFilter.set($event)">
          <option value="">All types</option>
          @for (t of types(); track t.id) { <option [value]="t.id">{{ t.name }}</option> }
        </select>
        <div class="form-check ms-1">
          <input class="form-check-input sk-check" type="checkbox" id="skInactive" [ngModel]="showInactive()" (ngModelChange)="showInactive.set($event)">
          <label class="form-check-label small" for="skInactive">Show deactivated</label>
        </div>
        @if (auth.hasPermission('stakeholder:create')) {
          <button class="btn btn-primary btn-sm ms-auto" type="button" (click)="editPerson(null)"><i class="fa fa-plus me-1"></i>New stakeholder</button>
        }
      </div>
      <div class="card"><div class="table-responsive">
        <table class="table table-hover align-middle mb-0">
          <thead class="table-light"><tr><th>Name</th><th>Organization</th><th>Type</th><th>Contact</th><th class="text-center">Active</th><th></th></tr></thead>
          <tbody>
            @for (s of shownPeople(); track s.id) {
              <tr [class.text-muted]="!s.isActive">
                <td><div class="fw-600">{{ s.name }}</div><div class="small text-muted">{{ s.jobTitle }}</div></td>
                <td>{{ s.organization || '—' }}</td>
                <td>@if (s.defaultType) { <span class="sk-type" [style.background]="(s.defaultType.color || '#6b7280') + '22'" [style.color]="s.defaultType.color || '#6b7280'">{{ s.defaultType.name }}</span> } @else { — }</td>
                <td class="small">@if (s.email) { <div><i class="fa fa-envelope me-1 text-muted"></i>{{ s.email }}</div> }@if (s.phone) { <div><i class="fa fa-phone me-1 text-muted"></i>{{ s.phone }}</div> }</td>
                <td class="text-center">@if (s.isActive) { <i class="fa fa-check text-success"></i> } @else { <span class="badge bg-secondary">Off</span> }</td>
                <td class="text-end text-nowrap">
                  @if (auth.hasPermission('stakeholder:update')) {
                    <button class="btn btn-sm btn-outline-secondary me-1" type="button" title="Edit" (click)="editPerson(s)"><i class="fa fa-pen"></i></button>
                    @if (!s.isActive) { <button class="btn btn-sm btn-outline-success me-1" type="button" title="Activate" (click)="activatePerson(s)"><i class="fa fa-rotate-left"></i></button> }
                  }
                  @if (auth.hasPermission('stakeholder:delete')) {
                    <button class="btn btn-sm btn-outline-danger" type="button" title="Delete" (click)="deletePerson(s)"><i class="fa fa-trash"></i></button>
                  }
                </td>
              </tr>
            } @empty { <tr><td colspan="6" class="text-center text-muted py-4">No stakeholders yet.</td></tr> }
          </tbody>
        </table>
      </div></div>
    } @else {
      <div class="d-flex mb-3">
        @if (auth.hasPermission('stakeholder_type:create')) {
          <button class="btn btn-primary btn-sm ms-auto" type="button" (click)="editType(null)"><i class="fa fa-plus me-1"></i>New type</button>
        }
      </div>
      <div class="card"><div class="table-responsive">
        <table class="table table-hover align-middle mb-0">
          <thead class="table-light"><tr><th>Type</th><th>Description</th><th class="text-center">Order</th><th class="text-center">Active</th><th></th></tr></thead>
          <tbody>
            @for (t of types(); track t.id) {
              <tr [class.text-muted]="!t.isActive">
                <td><span class="sk-type" [style.background]="(t.color || '#6b7280') + '22'" [style.color]="t.color || '#6b7280'">{{ t.name }}</span></td>
                <td class="small">{{ t.description || '—' }}</td>
                <td class="text-center">{{ t.order ?? 0 }}</td>
                <td class="text-center">@if (t.isActive) { <i class="fa fa-check text-success"></i> } @else { <span class="badge bg-secondary">Off</span> }</td>
                <td class="text-end text-nowrap">
                  @if (auth.hasPermission('stakeholder_type:update')) {
                    <button class="btn btn-sm btn-outline-secondary me-1" type="button" (click)="editType(t)"><i class="fa fa-pen"></i></button>
                  }
                  @if (auth.hasPermission('stakeholder_type:delete')) {
                    <button class="btn btn-sm btn-outline-danger" type="button" (click)="deleteType(t)"><i class="fa fa-trash"></i></button>
                  }
                </td>
              </tr>
            } @empty { <tr><td colspan="5" class="text-center text-muted py-4">No types yet.</td></tr> }
          </tbody>
        </table>
      </div></div>
    }

    <!-- person form -->
    @if (person(); as p) {
      <div class="sk-backdrop" (click)="person.set(null)"></div>
      <div class="sk-wrap"><div class="sk-modal">
        <div class="sk-head"><h6 class="mb-0 fw-bold">{{ p.id ? 'Edit stakeholder' : 'New stakeholder' }}</h6>
          <button class="btn btn-sm btn-light" type="button" (click)="person.set(null)"><i class="fa fa-times"></i></button></div>
        <div class="sk-body">
          <div class="row g-2">
            <div class="col-md-6"><label class="form-label small fw-bold">Name *</label><input class="form-control form-control-sm" [(ngModel)]="p.name"></div>
            <div class="col-md-6"><label class="form-label small fw-bold">Organization</label><input class="form-control form-control-sm" [(ngModel)]="p.organization"></div>
            <div class="col-md-6"><label class="form-label small fw-bold">Job title</label><input class="form-control form-control-sm" [(ngModel)]="p.jobTitle"></div>
            <div class="col-md-6"><label class="form-label small fw-bold">Type</label>
              <select class="form-select form-select-sm" [(ngModel)]="p.stakeholderTypeId">
                <option [ngValue]="null">—</option>
                @for (t of activeTypes(); track t.id) { <option [ngValue]="t.id">{{ t.name }}</option> }
              </select></div>
            <div class="col-md-6"><label class="form-label small fw-bold">Email</label><input type="email" class="form-control form-control-sm" [(ngModel)]="p.email"></div>
            <div class="col-md-6"><label class="form-label small fw-bold">Phone</label><input class="form-control form-control-sm" [(ngModel)]="p.phone"></div>
            <div class="col-md-8"><label class="form-label small fw-bold">Address</label><input class="form-control form-control-sm" [(ngModel)]="p.address"></div>
            <div class="col-md-4"><label class="form-label small fw-bold">City</label><input class="form-control form-control-sm" [(ngModel)]="p.city"></div>
            <div class="col-12"><label class="form-label small fw-bold">Notes</label><textarea rows="2" class="form-control form-control-sm" [(ngModel)]="p.notes"></textarea></div>
          </div>
        </div>
        <div class="sk-foot">
          <button class="btn btn-sm btn-outline-secondary" type="button" (click)="person.set(null)">Cancel</button>
          <button class="btn btn-sm btn-primary" type="button" [disabled]="saving()" (click)="savePerson(p)">Save</button>
        </div>
      </div></div>
    }

    <!-- type form -->
    @if (type(); as t) {
      <div class="sk-backdrop" (click)="type.set(null)"></div>
      <div class="sk-wrap"><div class="sk-modal" style="width:min(480px,100%)">
        <div class="sk-head"><h6 class="mb-0 fw-bold">{{ t.id ? 'Edit type' : 'New type' }}</h6>
          <button class="btn btn-sm btn-light" type="button" (click)="type.set(null)"><i class="fa fa-times"></i></button></div>
        <div class="sk-body">
          <div class="row g-2">
            <div class="col-9"><label class="form-label small fw-bold">Name *</label><input class="form-control form-control-sm" [(ngModel)]="t.name" placeholder="e.g. Consultant"></div>
            <div class="col-3"><label class="form-label small fw-bold">Color</label><input type="color" class="form-control form-control-sm form-control-color w-100" [(ngModel)]="t.color"></div>
            <div class="col-9"><label class="form-label small fw-bold">Description</label><input class="form-control form-control-sm" [(ngModel)]="t.description"></div>
            <div class="col-3"><label class="form-label small fw-bold">Order</label><input type="number" class="form-control form-control-sm" [(ngModel)]="t.order"></div>
            <div class="col-12"><div class="form-check"><input class="form-check-input sk-check" type="checkbox" id="tActive" [(ngModel)]="t.isActive"><label class="form-check-label small" for="tActive">Active</label></div></div>
          </div>
        </div>
        <div class="sk-foot">
          <button class="btn btn-sm btn-outline-secondary" type="button" (click)="type.set(null)">Cancel</button>
          <button class="btn btn-sm btn-primary" type="button" [disabled]="saving()" (click)="saveType(t)">Save</button>
        </div>
      </div></div>
    }
  `,
  styles: [`
    .fw-600 { font-weight: 600; }
    .sk-type { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; }
    .sk-check { position: static !important; margin: 0 6px 0 0 !important; }
    .form-check { padding-left: 0; display: flex; align-items: center; }
    .sk-backdrop { position: fixed; inset: 0; background: rgba(15,23,42,.55); z-index: 1050; }
    .sk-wrap { position: fixed; inset: 0; z-index: 1051; display: flex; align-items: center; justify-content: center; padding: 16px; pointer-events: none; }
    .sk-modal { pointer-events: auto; background: #fff; border-radius: 14px; width: min(680px, 100%); max-height: 92vh; display: flex; flex-direction: column; box-shadow: 0 20px 50px rgba(0,0,0,.25); }
    .sk-head, .sk-foot { padding: 14px 18px; display: flex; align-items: center; gap: 8px; }
    .sk-head { justify-content: space-between; border-bottom: 1px solid #e5e7eb; }
    .sk-foot { justify-content: flex-end; border-top: 1px solid #e5e7eb; }
    .sk-body { padding: 16px 18px; overflow: auto; }
  `],
})
export class StakeholdersComponent implements OnInit {
  private api = environment.apiUrl;
  tab = signal<'people' | 'types'>('people');
  people = signal<Stakeholder[]>([]);
  types = signal<SType[]>([]);
  search = signal('');
  typeFilter = signal('');
  showInactive = signal(false);
  person = signal<Stakeholder | null>(null);
  type = signal<SType | null>(null);
  saving = signal(false);

  activeTypes = computed(() => this.types().filter((t) => t.isActive !== false));
  shownPeople = computed(() => {
    const q = this.search().trim().toLowerCase();
    return this.people().filter((s) =>
      (this.showInactive() || s.isActive !== false) &&
      (!this.typeFilter() || s.stakeholderTypeId === this.typeFilter()) &&
      (!q || [s.name, s.organization, s.email, s.jobTitle].some((v) => (v || '').toLowerCase().includes(q))));
  });

  constructor(private http: HttpClient, public auth: AuthService, private route: ActivatedRoute) {}

  ngOnInit(): void {
    this.load();
    // ?new=1 — from "Add stakeholder" on a project: open the form straight away
    if (this.route.snapshot.queryParamMap.get('new')) this.editPerson(null);
  }

  load(): void {
    this.http.get<any>(`${this.api}/stakeholders`, { params: { all: 1, limit: 1000 } }).subscribe({
      next: (r) => this.people.set(Array.isArray(r?.data) ? r.data : r?.data?.stakeholders || r?.data?.rows || []),
    });
    this.http.get<any>(`${this.api}/stakeholder-types`, { params: { all: 1 } }).subscribe({
      next: (r) => this.types.set(r?.data?.types || []),
    });
  }

  editPerson(s: Stakeholder | null): void {
    this.person.set(s ? { ...s } : { id: '', name: '', country: 'Tanzania', stakeholderTypeId: null, isActive: true });
  }

  savePerson(p: Stakeholder): void {
    if (!p.name?.trim()) { Swal.fire('Missing name', "Enter the stakeholder's name.", 'warning'); return; }
    this.saving.set(true);
    const { id, defaultType, ...body } = p as any;
    if (!body.email) body.email = null;
    const req = id ? this.http.put<any>(`${this.api}/stakeholders/${id}`, body) : this.http.post<any>(`${this.api}/stakeholders`, body);
    req.subscribe({
      next: () => { this.saving.set(false); this.person.set(null); this.load(); Swal.fire({ icon: 'success', title: 'Saved', timer: 1200, showConfirmButton: false }); },
      error: (e) => { this.saving.set(false); Swal.fire('Error', e?.error?.message || 'Could not save', 'error'); },
    });
  }

  activatePerson(s: Stakeholder): void {
    this.http.put<any>(`${this.api}/stakeholders/${s.id}`, { isActive: true }).subscribe({ next: () => this.load() });
  }

  deletePerson(s: Stakeholder): void {
    Swal.fire({ icon: 'warning', title: `Delete "${s.name}"?`, text: 'A stakeholder already on a project or in letters is deactivated instead, to keep that history.',
      showCancelButton: true, confirmButtonText: 'Delete', confirmButtonColor: '#dc3545' }).then((r) => {
      if (!r.isConfirmed) return;
      this.http.delete<any>(`${this.api}/stakeholders/${s.id}`).subscribe({
        next: (res) => { this.load(); this.result(res); },
        error: (e) => Swal.fire('Error', e?.error?.message || 'Could not delete', 'error'),
      });
    });
  }

  editType(t: SType | null): void {
    this.type.set(t ? { ...t, isActive: t.isActive !== false } : { id: '', name: '', color: '#2563eb', order: this.types().length + 1, isActive: true });
  }

  saveType(t: SType): void {
    if (!t.name?.trim()) { Swal.fire('Missing name', 'Enter the type name.', 'warning'); return; }
    this.saving.set(true);
    const { id, ...body } = t as any;
    const req = id ? this.http.put<any>(`${this.api}/stakeholder-types/${id}`, body) : this.http.post<any>(`${this.api}/stakeholder-types`, body);
    req.subscribe({
      next: () => { this.saving.set(false); this.type.set(null); this.load(); },
      error: (e) => { this.saving.set(false); Swal.fire('Error', e?.error?.message || 'Could not save', 'error'); },
    });
  }

  deleteType(t: SType): void {
    Swal.fire({ icon: 'warning', title: `Delete type "${t.name}"?`, showCancelButton: true, confirmButtonText: 'Delete', confirmButtonColor: '#dc3545' }).then((r) => {
      if (!r.isConfirmed) return;
      this.http.delete<any>(`${this.api}/stakeholder-types/${t.id}`).subscribe({
        next: (res) => { this.load(); this.result(res); },
        error: (e) => Swal.fire('Error', e?.error?.message || 'Could not delete', 'error'),
      });
    });
  }

  private result(res: any): void {
    if (res?.data?.deleted === false) Swal.fire({ icon: 'info', title: 'Deactivated', text: res.message });
    else Swal.fire({ icon: 'success', title: 'Deleted', timer: 1200, showConfirmButton: false });
  }
}
