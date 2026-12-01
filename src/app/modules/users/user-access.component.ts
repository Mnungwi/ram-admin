import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import Swal from 'sweetalert2';
import { OverrideType, ProjectLevel, UserAccessService } from '../../core/services/user-access.service';
import { AuthService } from '../../core/services/auth.service';

interface PermRow {
  id: string;
  name: string;
  resource: string;
  action: string;
  description?: string;
  fromRole: boolean;
  override: OverrideType;
  globalOverride: OverrideType;
  effective: boolean;
  saving?: boolean;
}

interface Section {
  key: string;
  label: string;
  icon: string;
  rows: PermRow[];
  open: boolean;
}

/** Sehemu (module) kwa kila resource ya permission */
const MODULES: { label: string; icon: string; resources: string[] }[] = [
  { label: 'Projects', icon: 'fa-building', resources: ['project', 'activity', 'activity_type', 'team'] },
  { label: 'Finance', icon: 'fa-coins', resources: ['finance', 'invoice', 'payment', 'budget', 'expense'] },
  { label: 'Procurement & Suppliers', icon: 'fa-cart-shopping', resources: ['procurement', 'contract', 'purchase_order', 'supplier', 'lpo', 'requisition'] },
  { label: 'Store & Products', icon: 'fa-warehouse', resources: ['store', 'product', 'unit'] },
  { label: 'Technicians & Subcontractors', icon: 'fa-helmet-safety', resources: ['technician', 'subcontractor'] },
  { label: 'Safety', icon: 'fa-shield-halved', resources: ['safety'] },
  { label: 'Documents & Reports', icon: 'fa-folder-open', resources: ['document', 'report'] },
  { label: 'Letters', icon: 'fa-envelope', resources: ['letter'] },
  { label: 'Clients & Stakeholders', icon: 'fa-user-group', resources: ['client', 'stakeholder', 'stakeholder_type'] },
  { label: 'Users, Roles & Audit', icon: 'fa-user-shield', resources: ['user', 'role', 'permission', 'audit'] },
  { label: 'Website & Inquiries', icon: 'fa-globe', resources: ['website', 'inquiry', 'gallery'] },
  { label: 'Settings', icon: 'fa-gear', resources: ['settings'] },
];

@Component({
  selector: 'app-user-access',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './user-access.component.html',
  styleUrls: ['./user-access.component.css'],
})
export class UserAccessComponent implements OnInit {
  userId = '';
  loading = true;
  data: any = null;
  tab: 'projects' | 'permissions' = 'projects';

  // Projects
  projectSearch = '';
  savingProject: string | null = null;

  // Permissions
  scope = ''; // '' = jumla (global)
  permLoading = false;
  sections: Section[] = [];
  permSearch = '';
  permFilter: 'all' | 'allowed' | 'denied' | 'changed' = 'all';

  readonly levels: { key: ProjectLevel; label: string; icon: string; hint: string }[] = [
    { key: 'inherit', label: 'Default', icon: 'fa-rotate-left', hint: 'Follow role / team assignment' },
    { key: 'full', label: 'Full', icon: 'fa-eye', hint: 'Sees the project and all its details' },
    { key: 'summary', label: 'Summary', icon: 'fa-lock', hint: 'Sees it in the list, but not the details' },
    { key: 'none', label: 'No access', icon: 'fa-ban', hint: 'Cannot see this project at all' },
  ];

  constructor(
    private route: ActivatedRoute,
    private svc: UserAccessService,
    public auth: AuthService,
  ) {}

  ngOnInit(): void {
    this.userId = this.route.snapshot.paramMap.get('id') || '';
    const tab = this.route.snapshot.queryParamMap.get('tab');
    if (tab === 'permissions') this.tab = 'permissions';
    this.load();
  }

  get canEdit(): boolean {
    return this.auth.hasPermission('permission:assign') && this.userId !== this.auth.currentUser()?.id;
  }

  get isSelf(): boolean {
    return this.userId === this.auth.currentUser()?.id;
  }

  load(): void {
    this.svc.getAccess(this.userId).subscribe({
      next: (res: any) => {
        this.data = res?.data;
        this.loading = false;
        if (this.tab === 'permissions' && !this.sections.length) this.loadPermissions();
      },
      error: (err: any) => {
        this.loading = false;
        Swal.fire('Error', err?.error?.message || 'Could not load access.', 'error');
      },
    });
  }

  setTab(t: 'projects' | 'permissions'): void {
    this.tab = t;
    if (t === 'permissions' && !this.sections.length) this.loadPermissions();
  }

  // ── Header helpers ──
  initials(): string {
    const u = this.data?.user;
    return `${u?.firstName?.[0] || ''}${u?.lastName?.[0] || ''}`.toUpperCase();
  }

  get globalRoles(): any[] {
    return (this.data?.roles || []).filter((r: any) => !r.projectId);
  }

  get projectRoles(): any[] {
    return (this.data?.roles || []).filter((r: any) => r.projectId);
  }

  get scopeName(): string {
    if (!this.scope) return 'All projects & system-wide';
    const p = (this.data?.projects || []).find((x: any) => x.id === this.scope);
    return p ? `${p.projectCode ? p.projectCode + ' · ' : ''}${p.name}` : 'Project';
  }

  // ══════════════════════════════════════════════════════════
  // PROJECTS
  // ══════════════════════════════════════════════════════════
  get filteredProjects(): any[] {
    const q = this.projectSearch.trim().toLowerCase();
    return (this.data?.projects || []).filter((p: any) => !q || `${p.name} ${p.projectCode}`.toLowerCase().includes(q));
  }

  get projectCounts() {
    const list = this.data?.projects || [];
    return {
      full: list.filter((p: any) => p.level === 'full').length,
      summary: list.filter((p: any) => p.level === 'summary').length,
      none: list.filter((p: any) => p.level === 'none').length,
    };
  }

  selectedLevel(p: any): ProjectLevel {
    return p.explicit || 'inherit';
  }

  levelLabel(l: string): string {
    return ({ full: 'Full access', summary: 'Summary only', none: 'No access' } as any)[l] || l;
  }

  setLevel(p: any, level: ProjectLevel): void {
    if (!this.canEdit || this.selectedLevel(p) === level) return;
    this.savingProject = p.id;
    this.svc.setProjectLevel(this.userId, p.id, level).subscribe({
      next: (res: any) => {
        p.explicit = level === 'inherit' ? null : level;
        p.level = res?.data?.level || p.level;
        this.savingProject = null;
        this.toast(level === 'inherit' ? `${p.projectCode || p.name}: back to default` : `${p.projectCode || p.name}: ${this.levelLabel(p.level)}`);
        // Ruhusa za scope hiyo zimebadilika
        if (this.scope === p.id) this.loadPermissions();
      },
      error: (err: any) => {
        this.savingProject = null;
        Swal.fire('Error', err?.error?.message || 'Failed.', 'error');
      },
    });
  }

  openProjectPermissions(p: any): void {
    this.scope = p.id;
    this.tab = 'permissions';
    this.loadPermissions();
  }

  // ══════════════════════════════════════════════════════════
  // PERMISSIONS
  // ══════════════════════════════════════════════════════════
  loadPermissions(): void {
    this.permLoading = true;
    this.svc.getPermissions(this.userId, this.scope || null).subscribe({
      next: (res: any) => {
        const rows: PermRow[] = res?.data?.permissions || [];
        const open = new Set(this.sections.filter((s) => s.open).map((s) => s.key));
        const firstLoad = !this.sections.length;
        const used = new Set<string>();
        const sections: Section[] = MODULES.map((m) => {
          const r = rows.filter((x) => m.resources.includes(x.resource));
          r.forEach((x) => used.add(x.name));
          return { key: m.label, label: m.label, icon: m.icon, rows: r, open: firstLoad ? m.label === 'Projects' || m.label === 'Finance' : open.has(m.label) };
        });
        const rest = rows.filter((x) => !used.has(x.name));
        if (rest.length) sections.push({ key: 'Other', label: 'Other', icon: 'fa-ellipsis', rows: rest, open: open.has('Other') });
        this.sections = sections.filter((s) => s.rows.length);
        this.permLoading = false;
      },
      error: () => (this.permLoading = false),
    });
  }

  onScopeChange(): void {
    this.loadPermissions();
  }

  private matches(r: PermRow): boolean {
    const q = this.permSearch.trim().toLowerCase();
    if (q && !`${r.name} ${r.description || ''}`.toLowerCase().includes(q)) return false;
    if (this.permFilter === 'allowed') return r.effective;
    if (this.permFilter === 'denied') return !r.effective;
    if (this.permFilter === 'changed') return !!r.override;
    return true;
  }

  visibleRows(s: Section): PermRow[] {
    return s.rows.filter((r) => this.matches(r));
  }

  sectionStats(s: Section): { on: number; total: number; changed: number } {
    return { on: s.rows.filter((r) => r.effective).length, total: s.rows.length, changed: s.rows.filter((r) => r.override).length };
  }

  get totalChanged(): number {
    return this.sections.reduce((n, s) => n + s.rows.filter((r) => r.override).length, 0);
  }

  actionLabel(r: PermRow): string {
    return r.action.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }

  resourceLabel(r: PermRow): string {
    return r.resource.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }

  state(r: PermRow): 'role' | 'grant' | 'deny' {
    return r.override || 'role';
  }

  /** Thamani ambayo mtumiaji angepata bila override ya scope hii */
  baseValue(r: PermRow): boolean {
    if (r.globalOverride) return r.globalOverride === 'grant';
    return r.fromRole;
  }

  setOverride(r: PermRow, type: OverrideType): void {
    if (!this.canEdit || r.override === type) return;
    const prev = { override: r.override, effective: r.effective };
    r.override = type;
    r.effective = type ? type === 'grant' : this.baseValue(r);
    r.saving = true;
    this.svc.setPermission(this.userId, [r.name], type, this.scope || null).subscribe({
      next: () => {
        r.saving = false;
        if (r.name.startsWith('project:')) this.load();
      },
      error: (err: any) => {
        Object.assign(r, prev, { saving: false });
        Swal.fire('Error', err?.error?.message || 'Failed.', 'error');
      },
    });
  }

  bulk(s: Section, type: OverrideType): void {
    if (!this.canEdit) return;
    const rows = this.visibleRows(s);
    const verb = type === 'grant' ? 'Allow' : type === 'deny' ? 'Deny' : 'Reset';
    Swal.fire({
      title: `${verb} ${rows.length} permission(s)?`,
      html: `<b>${s.label}</b> — ${this.scopeName}`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: verb,
      confirmButtonColor: type === 'deny' ? '#dc2626' : type === 'grant' ? '#16a34a' : '#64748b',
    }).then((x) => {
      if (!x.isConfirmed) return;
      this.svc.setPermission(this.userId, rows.map((r) => r.name), type, this.scope || null).subscribe({
        next: () => {
          this.loadPermissions();
          this.load();
          this.toast(`${verb}: ${rows.length} permission(s)`);
        },
        error: (err: any) => Swal.fire('Error', err?.error?.message || 'Failed.', 'error'),
      });
    });
  }

  resetScope(): void {
    Swal.fire({
      title: 'Remove personal permissions?',
      html: `All allow/deny changes for <b>${this.scopeName}</b> will be removed — the user goes back to what their role gives.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#dc2626',
      confirmButtonText: 'Reset',
    }).then((x) => {
      if (!x.isConfirmed) return;
      this.svc.resetOverrides(this.userId, this.scope ? { projectId: this.scope } : { global: true }).subscribe({
        next: (res: any) => {
          this.toast(res?.message || 'Reset');
          this.loadPermissions();
          this.load();
        },
        error: (err: any) => Swal.fire('Error', err?.error?.message || 'Failed.', 'error'),
      });
    });
  }

  private toast(title: string): void {
    Swal.fire({ toast: true, position: 'top-end', icon: 'success', title, timer: 1800, showConfirmButton: false });
  }
}
