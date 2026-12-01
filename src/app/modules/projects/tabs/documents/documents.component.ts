import { FileDropComponent } from '../../../../shared/components/file-drop/file-drop.component';
import { Component, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CKEditorModule } from 'ng2-ckeditor';
import { CKEDITOR_CONFIG } from '../../../../shared/utils/ckeditor-config';
import { ActivatedRoute } from '@angular/router';
import {
  FormsModule,
  ReactiveFormsModule,
  FormBuilder,
  FormGroup,
  Validators,
} from '@angular/forms';
import { DocumentService, PhaseService } from '../../../../core/services/domain.services';
import { AuthService } from '../../../../core/services/auth.service';
import Swal from 'sweetalert2';
import { DocumentViewerService } from '../../../../core/services/document-viewer.service';
import { ReportsComponent, ReportActionEvent } from '../reports/reports.component';

const CATEGORIES = [
  'Contract',
  'BOQ',
  'Drawing',
  'Report',
  'Specification',
  'Permit',
  'Correspondence',
];
const REPORT_TYPES = [
  'Progress',
  'Test',
  'RFI',
  'Inspection',
  'Completion',
  'Environmental',
];
const DRAWING_TYPES = [
  'Structural',
  'Architectural',
  'Services',
];

// ── Contract options (category = 'Contract') ────────────────────────────
export const CONTRACT_TYPES = [
  'Main contract (Employer – Contractor)',
  'Consultancy / Supervision',
  'Supply contract',
  'Labour / Piece-work',
  'Plant / Equipment hire',
  'Lease / Rental',
  'Other',
];
export const CONTRACT_FORMS = [
  'FIDIC Red Book (Construction)',
  'FIDIC Yellow Book (Design & Build)',
  'FIDIC Silver Book (EPC / Turnkey)',
  'FIDIC Green Book (Short form)',
  'NEC4',
  'JCT',
  'PPRA Standard Bidding Document',
  'Bespoke / Custom',
];
export const CONTRACT_PRICING = ['Lump sum', 'Re-measurement (BOQ)', 'Cost reimbursable', 'Target cost', 'Schedule of rates'];
export const CONTRACT_STATUSES = ['Draft', 'Under negotiation', 'Signed', 'Active', 'Suspended', 'Completed', 'Terminated'];
export const CONTRACT_CURRENCIES = ['TZS', 'USD', 'EUR', 'GBP', 'KES'];
// Subcontracts are managed on the project's Subcontractors page, not here.
export const BOQ_TYPES = ['Tender BOQ (unpriced)', 'Priced / Contract BOQ', 'Variation BOQ', 'Re-measured BOQ', 'Final account'];

@Component({
  selector: 'app-documents',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, CKEditorModule, ReportsComponent, FileDropComponent],
  templateUrl: './documents.component.html',
  styleUrls: ['./documents.component.css'],
})
export class DocumentsComponent implements OnInit {
  ckeditorConfig = CKEDITOR_CONFIG;
  projectId = '';

  documents: any[] = [];
  filteredDocuments: any[] = [];
  phases: any[] = [];
  statuses = ['Completed', 'In Progress', 'Pending', 'Overdue'];
  loading = false;
  searchTerm = '';
  categoryFilter = '';

  editMode = false;
  editingDocumentId = '';

  categories = CATEGORIES;
  reportTypes = REPORT_TYPES;
  drawingTypes = DRAWING_TYPES;
  contractTypes = CONTRACT_TYPES;
  contractForms = CONTRACT_FORMS;
  contractPricing = CONTRACT_PRICING;
  contractStatuses = CONTRACT_STATUSES;
  currencies = CONTRACT_CURRENCIES;
  boqTypes = BOQ_TYPES;

  stats: any = {
    total: 0,
    Contract: 0,
    BOQ: 0,
    Drawing: 0,
    Report: 0,
    Specification: 0,
    Permit: 0,
    Correspondence: 0,
  };

  // Upload modal
  showUploadModal = false;
  uploadForm!: FormGroup;
  selectedFile: File | null = null;
  uploading = false;

  // Version history modal
  showVersionsModal = false;
  selectedDocument: any = null;
  versions: any[] = [];
  loadingVersions = false;
  newVersionFile: File | null = null;
  uploadingVersion = false;

  view: 'list' | 'grid' = 'list';

  // Sub-tab ya 'Report' inaonyesha ReportsComponent kamili (summary, by phase, by type, gantt)
  @ViewChild(ReportsComponent) reportsCmp?: ReportsComponent;

  constructor(
    private fb: FormBuilder,
    private docSvc: DocumentService,
    private phaseSvc: PhaseService,
    private route: ActivatedRoute,
    private viewer: DocumentViewerService,
    public auth: AuthService,
  ) {}


  ngOnInit(): void {
    const parent = this.route.parent;
    if (!parent) {
      console.error(
        'DocumentsComponent: hakuna parent route — hakiwezi kupata projectId',
      );
      return;
    }
    const cat = this.route.snapshot.queryParamMap.get('category');
    if (cat && CATEGORIES.includes(cat)) this.categoryFilter = cat;

    parent.paramMap.subscribe((params) => {
      const id = params.get('id');
      if (id) {
        this.projectId = id;
        this.load();
        this.loadStats();
        this.loadPhases();
      }
    });
  }

  loadPhases(): void {
    this.phaseSvc.getAll().subscribe({
      next: (res: any) => {
        this.phases = res?.data?.phases || res?.data || [];
      }
    });
  }

  load(): void {
    this.loading = true;
    this.docSvc.getAll(this.projectId).subscribe({
      next: (res: any) => {
        this.documents =
          res?.data?.rows || res?.data?.documents || res?.data || [];
        this.applyFilters();
        this.loading = false;
      },
      error: () => {
        this.loading = false;
      },
    });
  }

  /** Vitendo kutoka sub-tab ya Report vinatumia modal zile zile za Documents. */
  onReportAction(e: ReportActionEvent): void {
    switch (e.type) {
      case 'edit': return this.openEditModal(e.doc);
      case 'delete': return this.deleteDoc(e.doc);
      case 'preview': return this.openPreview(e.doc);
      case 'download': return this.download(e.doc);
      case 'versions': return this.openVersionsModal(e.doc);
    }
  }

  loadStats(): void {
    this.docSvc.getStats(this.projectId).subscribe({
      next: (res: any) => {
        this.stats = res?.data?.stats || this.stats;
      },
    });
  }

  applyFilters(): void {
    const term = this.searchTerm.trim().toLowerCase();
    this.filteredDocuments = this.documents.filter((d) => {
      const matchSearch =
        !term ||
        d.title?.toLowerCase().includes(term) ||
        d.description?.toLowerCase().includes(term);
      const matchCategory =
        !this.categoryFilter || d.category === this.categoryFilter;
      return matchSearch && matchCategory;
    });
  }

  setCategoryFilter(cat: string): void {
    this.categoryFilter = this.categoryFilter === cat ? '' : cat;
    this.applyFilters();
  }

  formatFileSize(bytes: number): string {
    if (!bytes) return '—';
    const units = ['B', 'KB', 'MB', 'GB'];
    let size = bytes;
    let i = 0;
    while (size >= 1024 && i < units.length - 1) {
      size /= 1024;
      i++;
    }
    return `${size.toFixed(size < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
  }

  getCategoryIcon(category: string): string {
    const map: Record<string, string> = {
      Contract: 'fa-file-signature',
      BOQ: 'fa-table-list',
      Drawing: 'fa-drafting-compass',
      Report: 'fa-chart-line',
      Specification: 'fa-list-alt',
      Permit: 'fa-stamp',
      Correspondence: 'fa-envelope',
    };
    return map[category] || 'fa-file';
  }

  // ══════════════════════════════════════════════════════════
  // UPLOAD & EDIT
  // ══════════════════════════════════════════════════════════

  /** Nested form for category 'Contract' — every contract option */
  private contractGroup(c: any = {}): FormGroup {
    return this.fb.group({
      contractNo: [c.contractNo || ''],
      contractType: [c.contractType || ''],
      contractForm: [c.contractForm || ''],
      pricingBasis: [c.pricingBasis || ''],
      contractStatus: [c.contractStatus || 'Signed'],
      // parties
      employer: [c.employer || ''],
      contractor: [c.contractor || ''],
      engineer: [c.engineer || ''],
      // value
      contractValue: [c.contractValue ?? ''],
      currency: [c.currency || 'TZS'],
      vatInclusive: [c.vatInclusive ?? true],
      // dates
      signedDate: [c.signedDate || ''],
      commencementDate: [c.commencementDate || ''],
      completionDate: [c.completionDate || ''],
      // payment terms
      advancePaymentPct: [c.advancePaymentPct ?? ''],
      retentionPct: [c.retentionPct ?? ''],
      retentionLimitPct: [c.retentionLimitPct ?? ''],
      paymentTermsDays: [c.paymentTermsDays ?? ''],
      ldPerDay: [c.ldPerDay ?? ''],
      ldCapPct: [c.ldCapPct ?? ''],
      defectsLiabilityMonths: [c.defectsLiabilityMonths ?? ''],
      // securities & insurance
      performanceSecurityPct: [c.performanceSecurityPct ?? ''],
      performanceSecurityExpiry: [c.performanceSecurityExpiry || ''],
      advanceGuaranteeExpiry: [c.advanceGuaranteeExpiry || ''],
      insurancePolicyNo: [c.insurancePolicyNo || ''],
      insuranceExpiry: [c.insuranceExpiry || ''],
    });
  }

  private boqGroup(b: any = {}): FormGroup {
    return this.fb.group({
      boqType: [b.boqType || ''],
      revision: [b.revision || ''],
      boqDate: [b.boqDate || ''],
      totalAmount: [b.totalAmount ?? ''],
      currency: [b.currency || 'TZS'],
      vatInclusive: [b.vatInclusive ?? false],
      preparedBy: [b.preparedBy || ''],
      billsCount: [b.billsCount ?? ''],
    });
  }

  get bf() {
    return (this.uploadForm.get('boq') as FormGroup).controls;
  }

  private boqPayload(): any {
    const raw = this.uploadForm.get('boq')?.value || {};
    const out: any = {};
    for (const [k, v] of Object.entries(raw)) {
      if (v === '' || v === null || v === undefined) continue;
      out[k] = (k === 'totalAmount' || k === 'billsCount') && !isNaN(+(v as any)) ? +(v as any) : v;
    }
    return out;
  }

  get cf() {
    return (this.uploadForm.get('contract') as FormGroup).controls;
  }

  /** Contract duration in days from commencement to completion */
  get contractDurationDays(): number | null {
    const c = this.uploadForm?.get('contract')?.value;
    if (!c?.commencementDate || !c?.completionDate) return null;
    const d = Math.round((new Date(c.completionDate).getTime() - new Date(c.commencementDate).getTime()) / 86400000);
    return d >= 0 ? d : null;
  }

  /** Retention / advance amounts from the % fields (shown live in the form) */
  pctOfValue(pct: any): number | null {
    const v = +this.uploadForm?.get('contract')?.value?.contractValue;
    return v > 0 && +pct > 0 ? Math.round((v * +pct) / 100) : null;
  }

  /** Clean contract object (empty strings dropped) for saving */
  private contractPayload(): any {
    const raw = this.uploadForm.get('contract')?.value || {};
    const out: any = {};
    for (const [k, v] of Object.entries(raw)) {
      if (v === '' || v === null || v === undefined) continue;
      out[k] = typeof v === 'string' && v.trim() !== '' && !isNaN(+v) && /Pct|Days|Months|Value|PerDay/.test(k) ? +v : v;
    }
    return out;
  }

  // ── Contract display helpers (list / preview) ─────────────────────────
  money(n: any, cur = 'TZS'): string {
    const v = Number(n) || 0;
    const a = Math.abs(v);
    const short = a >= 1e9 ? (v / 1e9).toFixed(2).replace(/\.?0+$/, '') + 'B' : a >= 1e6 ? (v / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : v.toLocaleString();
    return `${cur} ${short}`;
  }

  contractEnds(d: any): { text: string; cls: string } | null {
    const end = d?.contractDetails?.completionDate;
    if (!end) return null;
    const status = d.contractDetails.contractStatus;
    if (status === 'Completed' || status === 'Terminated') return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const days = Math.round((new Date(end + 'T00:00:00').getTime() - today.getTime()) / 86400000);
    if (days < 0) return { text: `Completion passed ${-days}d ago`, cls: 'ct-late' };
    if (days <= 30) return { text: `Completes in ${days}d`, cls: 'ct-soon' };
    return { text: `Completes ${new Date(end + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}`, cls: 'ct-ok' };
  }

  contractStatusCls(s: string): string {
    return ({ Active: 'ct-active', Signed: 'ct-signed', Completed: 'ct-done', Terminated: 'ct-term', Suspended: 'ct-susp' } as any)[s] || 'ct-draft';
  }

  openUploadModal(category = ''): void {
    this.editMode = false;
    this.editingDocumentId = '';
    this.uploadForm = this.fb.group({
      category: ['', Validators.required],
      reportType: [''],
      drawingType: [''],
      title: ['', Validators.required],
      description: [''],
      phaseId: [''],
      status: ['Completed'],
      submittedBy: [''],
      submittedOn: [new Date().toISOString().split('T')[0]],
      contract: this.contractGroup(),
      boq: this.boqGroup(),
    });
    this.selectedFile = null;

    this.bindCategoryValidators();
    if (category) this.uploadForm.get('category')?.setValue(category);
    this.showUploadModal = true;
  }

  openEditModal(doc: any): void {
    this.editMode = true;
    this.editingDocumentId = doc.id;
    this.uploadForm = this.fb.group({
      category: [doc.category || '', Validators.required],
      reportType: [doc.reportType || ''],
      drawingType: [doc.drawingType || ''],
      title: [doc.title || '', Validators.required],
      description: [doc.description || ''],
      phaseId: [doc.phaseId || ''],
      status: [doc.status || 'Completed'],
      submittedBy: [doc.submittedBy || ''],
      submittedOn: [doc.submittedOn ? doc.submittedOn.split('T')[0] : new Date().toISOString().split('T')[0]],
      contract: this.contractGroup(doc.contractDetails || {}),
      boq: this.boqGroup(doc.boqDetails || {}),
    });
    this.selectedFile = null;

    this.bindCategoryValidators();
    this.showUploadModal = true;
  }

  bindCategoryValidators(): void {
    this.uploadForm.get('category')?.valueChanges.subscribe((cat) => {
      const reportTypeCtrl = this.uploadForm.get('reportType');
      const drawingTypeCtrl = this.uploadForm.get('drawingType');

      if (cat === 'Report') {
        reportTypeCtrl?.setValidators([Validators.required]);
      } else {
        reportTypeCtrl?.clearValidators();
        reportTypeCtrl?.setValue('');
      }
      reportTypeCtrl?.updateValueAndValidity();

      if (cat === 'Drawing') {
        drawingTypeCtrl?.setValidators([Validators.required]);
      } else {
        drawingTypeCtrl?.clearValidators();
        drawingTypeCtrl?.setValue('');
      }
      drawingTypeCtrl?.updateValueAndValidity();

      const typeCtrl = this.uploadForm.get('contract.contractType');
      if (cat === 'Contract') typeCtrl?.setValidators([Validators.required]);
      else typeCtrl?.clearValidators();
      typeCtrl?.updateValueAndValidity();

      const boqCtrl = this.uploadForm.get('boq.boqType');
      if (cat === 'BOQ') boqCtrl?.setValidators([Validators.required]);
      else boqCtrl?.clearValidators();
      boqCtrl?.updateValueAndValidity();
    });
    // apply once for the current value (edit mode / preset category)
    const cur = this.uploadForm.get('category')?.value;
    if (cur === 'Contract') {
      this.uploadForm.get('contract.contractType')?.setValidators([Validators.required]);
      this.uploadForm.get('contract.contractType')?.updateValueAndValidity();
    }
    if (cur === 'BOQ') {
      this.uploadForm.get('boq.boqType')?.setValidators([Validators.required]);
      this.uploadForm.get('boq.boqType')?.updateValueAndValidity();
    }
  }

  closeUploadModal(): void {
    this.showUploadModal = false;
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.selectedFile = input.files?.[0] || null;
  }

  get uf() {
    return this.uploadForm.controls;
  }

  submitUpload(): void {
    if (this.uploadForm.invalid || (!this.editMode && !this.selectedFile)) {
      this.uploadForm.markAllAsTouched();
      if (!this.editMode && !this.selectedFile) {
        Swal.fire('Info', 'Please select a file to upload.', 'info');
      }
      return;
    }

    this.uploading = true;

    if (this.editMode) {
      const payload: any = { ...this.uploadForm.value };
      delete payload.contract;
      delete payload.boq;
      payload.contractDetails = payload.category === 'Contract' ? this.contractPayload() : null;
      payload.boqDetails = payload.category === 'BOQ' ? this.boqPayload() : null;
      this.docSvc.update(this.projectId, this.editingDocumentId, payload).subscribe({
        next: () => {
          this.uploading = false;
          this.closeUploadModal();
          Swal.fire('Success', 'Document updated successfully', 'success');
          this.load();
          this.reportsCmp?.load();
        },
        error: (err: any) => {
          this.uploading = false;
          Swal.fire('Error', err?.error?.message || 'Failed to update document', 'error');
        }
      });
    } else {
      const fd = new FormData();
      fd.append('file', this.selectedFile!);
      fd.append('category', this.uploadForm.value.category);
      if (this.uploadForm.value.reportType)
        fd.append('reportType', this.uploadForm.value.reportType);
      if (this.uploadForm.value.drawingType)
        fd.append('drawingType', this.uploadForm.value.drawingType);
      fd.append('title', this.uploadForm.value.title);
      if (this.uploadForm.value.description)
        fd.append('description', this.uploadForm.value.description);
      if (this.uploadForm.value.phaseId)
        fd.append('phaseId', this.uploadForm.value.phaseId);
      if (this.uploadForm.value.status)
        fd.append('status', this.uploadForm.value.status);
      if (this.uploadForm.value.submittedBy)
        fd.append('submittedBy', this.uploadForm.value.submittedBy);
      if (this.uploadForm.value.submittedOn)
        fd.append('submittedOn', this.uploadForm.value.submittedOn);
      if (this.uploadForm.value.category === 'Contract')
        fd.append('contractDetails', JSON.stringify(this.contractPayload()));
      if (this.uploadForm.value.category === 'BOQ')
        fd.append('boqDetails', JSON.stringify(this.boqPayload()));

      this.docSvc.uploadDocument(this.projectId, fd).subscribe({
        next: () => {
          this.uploading = false;
          this.closeUploadModal();
          Swal.fire('Success', 'Document uploaded successfully', 'success');
          this.load();
          this.reportsCmp?.load();
          this.loadStats();
        },
        error: (err: any) => {
          this.uploading = false;
          Swal.fire('Error', err?.error?.message || 'Upload failed', 'error');
        },
      });
    }
  }

  // ══════════════════════════════════════════════════════════
  // DOWNLOAD / DELETE
  // ══════════════════════════════════════════════════════════

  // Preview: viewer ya nyaraka (modal) — si tab mpya
  openPreview(doc: any, versionId?: string): void {
    const parent = versionId ? this.selectedDocument : doc;
    const docId = parent?.id || doc.id;
    const who = doc.uploadedBy ? `${doc.uploadedBy.firstName} ${doc.uploadedBy.lastName}` : '';
    this.viewer.open(
      {
        name: doc.fileName || doc.title || 'Document',
        url: this.docSvc.getPreviewUrl(this.projectId, docId, versionId),
        mimeType: doc.mimeType || parent?.mimeType,
        size: doc.fileSize,
        meta: [
          { label: 'Title', value: parent?.title || doc.title },
          { label: 'Category', value: [parent?.category, parent?.reportType || parent?.drawingType].filter(Boolean).join(' · ') },
          { label: 'Version', value: `v${doc.version || parent?.version || 1}${versionId ? '' : ' (current)'}` },
          { label: 'Uploaded', value: `${new Date(doc.createdAt || doc.updatedAt).toLocaleString('en-GB')}${who ? ' · ' + who : ''}` },
          ...this.contractMeta(parent?.contractDetails),
          ...this.boqMeta(parent?.boqDetails),
        ],
      },
      0,
      parent?.title || '',
    );
  }

  private boqMeta(b: any): { label: string; value: string }[] {
    if (!b) return [];
    const rows: [string, any][] = [
      ['BOQ type', b.boqType],
      ['Revision', b.revision],
      ['BOQ date', b.boqDate ? new Date(b.boqDate + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : ''],
      ['Total', b.totalAmount ? `${b.currency || 'TZS'} ${(+b.totalAmount).toLocaleString()}${b.vatInclusive ? ' (incl. VAT)' : ' (excl. VAT)'}` : ''],
      ['Prepared by', b.preparedBy],
      ['Bills / sections', b.billsCount],
    ];
    return rows.filter(([, v]) => v).map(([label, value]) => ({ label, value: String(value) }));
  }

  private contractMeta(c: any): { label: string; value: string }[] {
    if (!c) return [];
    const fd = (d: string) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
    const rows: [string, any][] = [
      ['Contract No.', c.contractNo],
      ['Contract type', c.contractType],
      ['Form / conditions', c.contractForm],
      ['Pricing', c.pricingBasis],
      ['Status', c.contractStatus],
      ['Employer / Client', c.employer],
      ['Contractor / Party', c.contractor],
      ['Engineer / Consultant', c.engineer],
      ['Contract value', c.contractValue ? `${c.currency || 'TZS'} ${(+c.contractValue).toLocaleString()}${c.vatInclusive === false ? ' (excl. VAT)' : ' (incl. VAT)'}` : ''],
      ['Signed', fd(c.signedDate)],
      ['Commencement → Completion', c.commencementDate || c.completionDate ? `${fd(c.commencementDate) || '—'} → ${fd(c.completionDate) || '—'}` : ''],
      ['Advance payment', c.advancePaymentPct ? `${c.advancePaymentPct}%` : ''],
      ['Retention', c.retentionPct ? `${c.retentionPct}%${c.retentionLimitPct ? ` (limit ${c.retentionLimitPct}%)` : ''}` : ''],
      ['Payment terms', c.paymentTermsDays ? `${c.paymentTermsDays} days` : ''],
      ['Liquidated damages', c.ldPerDay ? `${(+c.ldPerDay).toLocaleString()} / day${c.ldCapPct ? ` (cap ${c.ldCapPct}%)` : ''}` : ''],
      ['Defects liability', c.defectsLiabilityMonths ? `${c.defectsLiabilityMonths} months` : ''],
      ['Performance security', c.performanceSecurityPct ? `${c.performanceSecurityPct}%${c.performanceSecurityExpiry ? ` · expires ${fd(c.performanceSecurityExpiry)}` : ''}` : ''],
      ['Advance guarantee expiry', fd(c.advanceGuaranteeExpiry)],
      ['Insurance (CAR)', c.insurancePolicyNo || c.insuranceExpiry ? `${c.insurancePolicyNo || ''}${c.insuranceExpiry ? ` · expires ${fd(c.insuranceExpiry)}` : ''}` : ''],
    ];
    return rows.filter(([, v]) => v).map(([label, value]) => ({ label, value: String(value) }));
  }

  download(doc: any): void {
    this.viewer.download(this.docSvc.getDownloadUrl(this.projectId, doc.id), doc.fileName || doc.title || 'document');
  }

  downloadVersion(ver: any): void {
    if (!this.selectedDocument) return;
    this.viewer.download(this.docSvc.getDownloadUrl(this.projectId, this.selectedDocument.id, ver.id), ver.fileName || 'document');
  }

  previewVersion(ver: any): void {
    if (!this.selectedDocument) return;
    this.openPreview(ver, ver.id);
  }

  deleteDoc(doc: any): void {
    Swal.fire({
      title: 'Delete Document?',
      text: `Delete "${doc.title}"? This cannot be undone.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      confirmButtonText: 'Yes, delete!',
    }).then((r) => {
      if (!r.isConfirmed) return;
      this.docSvc.delete(this.projectId, doc.id).subscribe({
        next: () => {
          this.load();
          this.loadStats();
          this.reportsCmp?.load();
          Swal.fire({
            icon: 'success',
            title: 'Deleted!',
            timer: 1200,
            showConfirmButton: false,
          });
        },
        error: (err: any) =>
          Swal.fire('Error', err?.error?.message || 'Failed.', 'error'),
      });
    });
  }

  // ══════════════════════════════════════════════════════════
  // VERSION HISTORY
  // ══════════════════════════════════════════════════════════

  openVersionsModal(doc: any): void {
    this.selectedDocument = doc;
    this.newVersionFile = null;
    this.loadingVersions = true;
    this.showVersionsModal = true;
    this.docSvc.getVersions(this.projectId, doc.id).subscribe({
      next: (res: any) => {
        this.versions = res?.data?.versions || [];
        this.loadingVersions = false;
      },
      error: () => {
        this.loadingVersions = false;
      },
    });
  }

  closeVersionsModal(): void {
    this.showVersionsModal = false;
    this.selectedDocument = null;
    this.versions = [];
  }

  onNewVersionFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.newVersionFile = input.files?.[0] || null;
  }

  uploadNewVersion(): void {
    if (!this.newVersionFile) {
      Swal.fire('Info', 'Select a file first.', 'info');
      return;
    }
    this.uploadingVersion = true;
    const fd = new FormData();
    fd.append('file', this.newVersionFile);
    this.docSvc
      .uploadNewVersion(this.projectId, this.selectedDocument.id, fd)
      .subscribe({
        next: (res: any) => {
          this.uploadingVersion = false;
          this.load();
          this.reportsCmp?.load();
          this.closeVersionsModal();
          Swal.fire({
            icon: 'success',
            title: res?.message || 'New version uploaded!',
            timer: 1800,
            showConfirmButton: false,
          });
        },
        error: (err: any) => {
          this.uploadingVersion = false;
          Swal.fire(
            'Error',
            err?.error?.message || 'Failed to upload new version.',
            'error',
          );
        },
      });
  }
}
