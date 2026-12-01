import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { FormsModule, ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { SupplierService } from '../../core/services/domain.services';
import { AuthService } from '../../core/services/auth.service';
import { CKEditorModule } from 'ng2-ckeditor';
import { CKEDITOR_CONFIG } from '../../shared/utils/ckeditor-config';
import Swal from 'sweetalert2';

type SortKey = 'name' | 'balance' | 'purchased' | 'orders' | 'recent';

interface SupplierStats {
  orders: number;
  openOrders: number;
  purchased: number;
  projects: number;
  lastOrderDate: string | null;
  invoices: number;
  invoiced: number;
  paid: number;
  balance: number;
  overdue: number;
}

const EMPTY_STATS: SupplierStats = {
  orders: 0, openOrders: 0, purchased: 0, projects: 0, lastOrderDate: null,
  invoices: 0, invoiced: 0, paid: 0, balance: 0, overdue: 0,
};

const VIEW_KEY = 'suppliers.view';

@Component({
  selector: 'app-suppliers',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, RouterLink, CKEditorModule],
  templateUrl: './suppliers.component.html',
  styleUrls: ['./suppliers.component.css'],
})
export class SuppliersComponent implements OnInit {
  ckeditorConfig = CKEDITOR_CONFIG;
  suppliers: any[] = [];
  filteredSuppliers: any[] = [];
  categories: string[] = [];
  stats: Record<string, SupplierStats> = {};
  loading = false;

  searchTerm = '';
  categoryFilter = '';
  statusFilter: 'all' | 'active' | 'inactive' | 'owing' = 'all';
  sortKey: SortKey = 'name';
  view: 'cards' | 'table' = 'cards';

  showModal = false;
  editMode = false;
  selectedSupplier: any = null;
  form!: FormGroup;
  saving = false;
  openMenuId: string | null = null;

  // Pagination
  currentPage = 1;
  pageSize = 12;
  totalPages = 1;

  get paginatedSuppliers(): any[] {
    const start = (this.currentPage - 1) * this.pageSize;
    return this.filteredSuppliers.slice(start, start + this.pageSize);
  }

  get activeCount() { return this.suppliers.filter((s) => s.isActive).length; }
  get inactiveCount() { return this.suppliers.filter((s) => !s.isActive).length; }
  get owingCount() { return this.suppliers.filter((s) => this.st(s).balance > 0.009).length; }
  get totalPurchased() { return this.sum('purchased'); }
  get totalPaid() { return this.sum('paid'); }
  get totalBalance() { return this.sum('balance'); }
  get totalOverdue() { return this.sum('overdue'); }
  get paidPct() {
    const inv = this.sum('invoiced');
    return inv > 0 ? Math.min(100, Math.round((this.totalPaid / inv) * 100)) : 0;
  }

  constructor(
    private fb: FormBuilder,
    private supplierSvc: SupplierService,
    public auth: AuthService,
    private router: Router,
  ) {}

  ngOnInit() {
    try {
      const v = localStorage.getItem(VIEW_KEY);
      if (v === 'cards' || v === 'table') this.view = v;
    } catch { /* storage unavailable */ }
    this.loadSuppliers();
  }

  loadSuppliers() {
    this.loading = true;
    this.supplierSvc.getAll().subscribe({
      next: (res: any) => {
        this.suppliers = res.data?.suppliers || res.data || [];
        this.categories = [...new Set(this.suppliers.map((s) => s.category).filter(Boolean))].sort() as string[];
        this.applyFilters(false);
        this.loading = false;
      },
      error: () => { this.loading = false; },
    });
    this.supplierSvc.getStats().subscribe({
      next: (res: any) => {
        this.stats = res.data?.stats || {};
        this.applyFilters(false);
      },
      error: () => {},
    });
  }

  st(s: any): SupplierStats {
    return this.stats[s?.id] || EMPTY_STATS;
  }

  private sum(k: keyof SupplierStats): number {
    return this.suppliers.reduce((t, s) => t + (Number(this.st(s)[k]) || 0), 0);
  }

  paidPctOf(s: any): number {
    const x = this.st(s);
    return x.invoiced > 0 ? Math.min(100, Math.round((x.paid / x.invoiced) * 100)) : 0;
  }

  setView(v: 'cards' | 'table') {
    this.view = v;
    try { localStorage.setItem(VIEW_KEY, v); } catch { /* ignore */ }
  }

  setCategory(c: string) {
    this.categoryFilter = this.categoryFilter === c ? '' : c;
    this.applyFilters();
  }

  setStatus(s: 'all' | 'active' | 'inactive' | 'owing') {
    this.statusFilter = s;
    this.applyFilters();
  }

  sortBy(k: SortKey) {
    this.sortKey = k;
    this.applyFilters(false);
  }

  applyFilters(resetPage = true) {
    const term = this.searchTerm.trim().toLowerCase();
    const list = this.suppliers.filter((s) => {
      const matchSearch =
        !term ||
        [s.name, s.email, s.phone, s.category, s.taxNumber, this.plain(s.address)].some((v) => (v || '').toLowerCase().includes(term));
      const matchCat = !this.categoryFilter || s.category === this.categoryFilter;
      const matchStatus =
        this.statusFilter === 'all' ||
        (this.statusFilter === 'active' && s.isActive) ||
        (this.statusFilter === 'inactive' && !s.isActive) ||
        (this.statusFilter === 'owing' && this.st(s).balance > 0.009);
      return matchSearch && matchCat && matchStatus;
    });
    const by: Record<SortKey, (a: any, b: any) => number> = {
      name: (a, b) => (a.name || '').localeCompare(b.name || ''),
      balance: (a, b) => this.st(b).balance - this.st(a).balance,
      purchased: (a, b) => this.st(b).purchased - this.st(a).purchased,
      orders: (a, b) => this.st(b).orders - this.st(a).orders,
      recent: (a, b) => (this.st(b).lastOrderDate || '').localeCompare(this.st(a).lastOrderDate || ''),
    };
    this.filteredSuppliers = list.sort(by[this.sortKey]);
    this.totalPages = Math.max(1, Math.ceil(this.filteredSuppliers.length / this.pageSize));
    if (resetPage || this.currentPage > this.totalPages) this.currentPage = 1;
  }

  clearFilters() {
    this.searchTerm = '';
    this.categoryFilter = '';
    this.statusFilter = 'all';
    this.applyFilters();
  }

  get hasFilters(): boolean {
    return !!(this.searchTerm || this.categoryFilter || this.statusFilter !== 'all');
  }

  openLedger(s: any) {
    this.router.navigate(['/suppliers', s.id, 'ledger']);
  }

  toggleMenu(s: any, e: Event) {
    e.stopPropagation();
    this.openMenuId = this.openMenuId === s.id ? null : s.id;
  }

  closeMenu() {
    this.openMenuId = null;
  }

  initForm(s?: any) {
    this.form = this.fb.group({
      name: [s?.name || '', [Validators.required, Validators.minLength(2)]],
      email: [s?.email || '', [Validators.email]],
      phone: [s?.phone || ''],
      address: [this.plain(s?.address) || ''],
      category: [s?.category || ''],
      taxNumber: [s?.taxNumber || ''],
      bankDetails: [s?.bankDetails || ''],
      notes: [s?.notes || ''],
      isActive: [s?.isActive ?? true],
    });
  }

  openAddModal() {
    this.editMode = false;
    this.selectedSupplier = null;
    this.initForm();
    this.showModal = true;
  }

  openEditModal(s: any, e?: Event) {
    e?.stopPropagation();
    this.closeMenu();
    this.editMode = true;
    this.selectedSupplier = s;
    this.initForm(s);
    this.showModal = true;
  }

  closeModal() {
    this.showModal = false;
    this.selectedSupplier = null;
  }

  onSubmit() {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.saving = true;
    const val = this.form.value;
    const call = this.editMode && this.selectedSupplier
      ? this.supplierSvc.update(this.selectedSupplier.id, val)
      : this.supplierSvc.create(val);
    call.subscribe({
      next: () => {
        this.saving = false;
        this.closeModal();
        this.loadSuppliers();
        Swal.fire({ icon: 'success', title: this.editMode ? 'Supplier updated' : 'Supplier added', timer: 1500, showConfirmButton: false });
      },
      error: (err: any) => {
        this.saving = false;
        Swal.fire({ icon: 'error', title: 'Error', text: err?.error?.message || 'Failed to save.' });
      },
    });
  }

  toggleActive(s: any, e?: Event) {
    e?.stopPropagation();
    this.closeMenu();
    this.supplierSvc.update(s.id, { isActive: !s.isActive }).subscribe({
      next: () => {
        s.isActive = !s.isActive;
        this.applyFilters(false);
      },
      error: (err: any) => Swal.fire({ icon: 'error', title: 'Error', text: err?.error?.message || 'Failed.' }),
    });
  }

  deleteSupplier(s: any, e?: Event) {
    e?.stopPropagation();
    this.closeMenu();
    Swal.fire({
      title: 'Delete supplier?',
      text: `Delete "${s.name}"? A supplier that already has LPOs or invoices is deactivated instead, to keep that history.`,
      icon: 'warning', showCancelButton: true,
      confirmButtonColor: '#ef4444', confirmButtonText: 'Yes, delete',
    }).then((r) => {
      if (!r.isConfirmed) return;
      this.supplierSvc.delete(s.id).subscribe({
        next: (res: any) => {
          this.loadSuppliers();
          if (res?.data?.deleted === false) Swal.fire({ icon: 'info', title: 'Deactivated', text: res.message });
          else Swal.fire({ icon: 'success', title: 'Deleted', timer: 1200, showConfirmButton: false });
        },
        error: (err: any) => Swal.fire({ icon: 'error', title: 'Cannot delete', text: err?.error?.message || 'Failed.' }),
      });
    });
  }

  /** Address/notes were once saved from a rich-text editor — show them as text. */
  plain(html: any): string {
    return String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  }

  getInitials(name: string): string {
    return name?.split(' ').filter(Boolean).map((w) => w[0]).join('').toUpperCase().slice(0, 2) || '?';
  }

  getAvatarColor(name: string): string {
    const colors = ['#4f46e5', '#7c3aed', '#059669', '#ea580c', '#db2777', '#0891b2', '#ca8a04', '#2563eb'];
    let h = 0;
    for (const ch of name || '') h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return colors[h % colors.length];
  }

  daysAgo(d: string | null): string {
    if (!d) return 'No orders yet';
    const days = Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
    if (days <= 0) return 'Ordered today';
    if (days === 1) return 'Ordered yesterday';
    if (days < 30) return `Ordered ${days} days ago`;
    if (days < 365) return `Ordered ${Math.floor(days / 30)} mo ago`;
    return `Ordered ${Math.floor(days / 365)} yr ago`;
  }

  /** 162,356,000 → "162.4M" */
  compact(n: any): string {
    const v = Number(n) || 0;
    const a = Math.abs(v);
    if (a >= 1e9) return (v / 1e9).toFixed(a >= 1e10 ? 0 : 1).replace(/\.0$/, '') + 'B';
    if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
    if (a >= 1e3) return (v / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'K';
    return v.toLocaleString();
  }

  money(n: any): string {
    return (Number(n) || 0).toLocaleString('en-US', { maximumFractionDigits: 0 });
  }

  telHref(p: string): string {
    return 'tel:' + String(p || '').replace(/[^\d+]/g, '');
  }

  changePage(p: number) {
    if (p >= 1 && p <= this.totalPages) this.currentPage = p;
  }

  getPages(): number[] {
    return Array.from({ length: this.totalPages }, (_, i) => i + 1);
  }

  get f() { return this.form.controls; }
  get Math() { return Math; }
}
