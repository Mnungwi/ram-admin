import { inject, Component, OnInit, OnChanges, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import {
  FormsModule,
  ReactiveFormsModule,
  FormBuilder,
  FormGroup,
  FormArray,
  Validators,
} from '@angular/forms';
import {
  ProjectService,
  SupplierService,
  ProductService,
  UnitService,
} from '../../../../core/services/domain.services';
import {
  SearchableSelectComponent,
  SelectOption,
} from '../../../../shared/components/searchable-select/searchable-select.component';
import { AuthService } from '../../../../core/services/auth.service';
import { CKEditorModule } from 'ng2-ckeditor';
import { CKEDITOR_CONFIG } from '../../../../shared/utils/ckeditor-config';
import Swal from 'sweetalert2';
import { AttachmentsComponent } from '../../../../shared/components/attachments/attachments.component';
import { MaterialBudgetGuardService } from '../../../../core/services/material-budget-guard.service';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ApprovalProgressComponent } from '../../../../shared/components/approval-progress/approval-progress.component';
import { buildLpoPdfUrl, downloadLpoExcel, downloadLpoPdf, lpoHasPrices } from '../../../../shared/utils/lpo-document';

@Component({
  selector: 'app-lpo',
  standalone: true,
  imports: [ApprovalProgressComponent, 
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    SearchableSelectComponent,
    CKEditorModule, AttachmentsComponent],
  templateUrl: './lpo.component.html',
  styleUrls: ['./lpo.component.css'],
})
export class LpoComponent implements OnInit, OnChanges {
  ckeditorConfig = CKEDITOR_CONFIG;
  @Input() projectId = '';
  // opened directly at /projects/:id/<tab> (not inside Procurement) → take the id from the URL
  private routeRef = inject(ActivatedRoute);

  lpos: any[] = [];
  filteredLpos: any[] = [];
  loading = false;
  searchTerm = '';
  statusFilter = '';
  myTurnOnly = false;
  currentPage = 1;
  pageSize = 10;
  totalPages = 1;

  view: 'list' | 'detail' | 'form' | 'from-rn' = 'list';
  selectedLPO: any = null;
  editMode = false;

  suppliers: any[] = [];
  supplierOptions: SelectOption[] = [];
  activityOptions: SelectOption[] = [];
  requisitions: any[] = [];
  requisitionOptions: SelectOption[] = [];
  selectedRN: any = null;

  // Products & Units from DB
  products: any[] = [];
  units: any[] = [];
  productOptions: SelectOption[] = [];
  unitOptions: SelectOption[] = [];

  form!: FormGroup;
  rnForm!: FormGroup;
  saving = false;

  commentText = '';
  isInternalComment = false;
  addingComment = false;

  showReceiveModal = false;
  receiveItems: any[] = [];
  receivingComment = '';
  receiving = false;

  actionLoading = false;
  taxRate = 18;

  // Supplier prices — entered at "Mark as Sent", editable afterwards
  priceModal: { open: boolean; mode: 'send' | 'edit'; rows: any[]; taxRate: number; comment: string } = {
    open: false, mode: 'send', rows: [], taxRate: 18, comment: '',
  };
  savingPrices = false;

  // Printable LPO preview
  previewOpen = false;
  previewUrl: SafeResourceUrl | null = null;
  private previewRawUrl: string | null = null;
  previewLoading = false;
  exporting: '' | 'pdf' | 'excel' = '';

  readonly hasPrices = lpoHasPrices;

  get paginatedLpos(): any[] {
    const start = (this.currentPage - 1) * this.pageSize;
    return this.filteredLpos.slice(start, start + this.pageSize);
  }
  get totalCount() {
    return this.lpos.length;
  }
  get totalLPOAmount(): number {
    // only LPOs whose supplier prices are known
    return this.lpos.filter((l) => lpoHasPrices(l)).reduce((s, l) => s + parseFloat(l.total || 0), 0);
  }
  get draftCount() {
    return this.lpos.filter((l) => l.status === 'draft').length;
  }
  get pendingCount() {
    return this.lpos.filter((l) => l.status === 'submitted').length;
  }
  get approvedCount() {
    return this.lpos.filter((l) => l.status === 'approved').length;
  }
  get sentCount() {
    return this.lpos.filter((l) => l.status === 'sent').length;
  }
  get receivedCount() {
    return this.lpos.filter((l) => ['received', 'partial'].includes(l.status))
      .length;
  }
  constructor(
    private fb: FormBuilder,
    private projectSvc: ProjectService,
    private supplierSvc: SupplierService,
    private productSvc: ProductService,
    private unitSvc: UnitService,
    public auth: AuthService,
    private budgetGuard: MaterialBudgetGuardService,
    private sanitizer: DomSanitizer,
  ) {}

  ngOnInit() {
    if (!this.projectId) {
      const id = this.routeRef.parent?.snapshot.paramMap.get('id') || this.routeRef.snapshot.paramMap.get('id');
      if (id) this.projectId = id;
    }
    if (this.projectId) {
      this.loadAll();
      // ?open=<id> — a link from My Approvals / Store opens that LPO
      const open = this.routeRef.snapshot.queryParamMap.get('open');
      if (open) this.loadDetail(open);
    }
  }

  ngOnChanges() {
    if (this.projectId) this.loadAll();
  }

  loadAll() {
    this.loadLpos();
    this.loadSuppliers();
    this.loadRequisitions();
    this.loadProducts();
    this.loadUnits();
    this.loadActivities();
  }

  loadProducts() {
    this.productSvc.getAll().subscribe({
      next: (res: any) => {
        this.products = res.data?.products || [];
        this.productOptions = this.products.map((p) => ({
          value: p.id,
          label: p.name,
          sublabel: `${p.code || ''} ${p.uom ? '— ' + p.uom.name : ''}`.trim(),
        }));
      },
    });
  }

  loadUnits() {
    this.unitSvc.getAll().subscribe({
      next: (res: any) => {
        this.units = res.data?.units || [];
        this.unitOptions = this.units.map((u) => ({
          value: u.name,
          label: u.name,
          sublabel: u.abbreviation || '',
        }));
      },
    });
  }

  loadLpos() {
    this.loading = true;
    this.projectSvc.getLpos(this.projectId).subscribe({
      next: (res: any) => {
        this.lpos = Array.isArray(res.data)
          ? res.data
          : res.data?.rows || res.data?.lpos || res.data || [];
        this.applyFilters();
        this.loading = false;
      },
      error: () => {
        this.loading = false;
      },
    });
  }

  loadSuppliers() {
    this.supplierSvc.getAll().subscribe({
      next: (res: any) => {
        this.suppliers =
          res.data?.suppliers || res.data?.rows || res.data || [];
        this.supplierOptions = this.suppliers.map((s) => ({
          value: s.id,
          label: s.name,
          sublabel: s.category || '',
        }));
      },
    });
  }

  loadRequisitions() {
    this.projectSvc.getRequisitions(this.projectId).subscribe({
      next: (res: any) => {
        const all = Array.isArray(res.data)
          ? res.data
          : res.data?.rows || res.data?.requisitions || res.data || [];
        // Show all requisitions
        this.requisitions = all;
        this.requisitionOptions = all.map((r: any) => ({
          value: r.id,
          label: r.requisitionNo,
          sublabel: `${r.siteLocation || ''} — ${r.status}`,
        }));
      },
    });
  }

  loadActivities(): void {
    this.projectSvc.getActivities(this.projectId).subscribe({
      next: (res: any) => {
        const activities =
          res?.data?.activities || res?.data?.rows || res?.data || [];
        this.activityOptions = activities
          .map((a: any) => ({
            value: a.id,
            label: (a.name || '').toString().trim(),
          }))
          .filter((o: any) => o.value && o.label);
      },
    });
  }

  loadDetail(id: string) {
    this.projectSvc.getLpo(this.projectId, id).subscribe({
      next: (res: any) => {
        this.selectedLPO = res.data?.lpo || res.data;
        this.view = 'detail';
        this.receiveItems = (this.selectedLPO.items || []).map((i: any) => ({
          ...i,
          quantityReceived: i.quantityReceived || i.quantity,
        }));
      },
      error: () => Swal.fire('Error', 'Failed to load LPO.', 'error'),
    });
  }

  applyFilters() {
    this.filteredLpos = this.lpos.filter((l) => {
      const s = this.searchTerm.toLowerCase();
      const matchSearch =
        !s ||
        l.lpoNo?.toLowerCase().includes(s) ||
        (l.supplier?.name || '').toLowerCase().includes(s);
      const matchStatus = !this.statusFilter || l.status === this.statusFilter;
      return matchSearch && matchStatus && (!this.myTurnOnly || this.isMyTurn(l));
    });
    this.totalPages = Math.ceil(this.filteredLpos.length / this.pageSize);
    this.currentPage = 1;
  }

  initForm(lpo?: any) {
    this.taxRate = lpo?.taxRate || 18;
    this.form = this.fb.group({
      supplierId: [
        lpo?.supplierId || lpo?.supplier?.id || '',
        Validators.required,
      ],
      activityId: [
        lpo?.activityId || lpo?.activity?.id || '',
        Validators.required,
      ],
      requisitionId: [lpo?.requisitionId || lpo?.requisition?.id || null],
      date: [
        lpo?.date || new Date().toISOString().split('T')[0],
        Validators.required,
      ],
      deliveryDate: [lpo?.deliveryDate || ''],
      deliveryAddress: [lpo?.deliveryAddress || ''],
      currency: [lpo?.currency || 'TZS'],
      taxRate: [lpo?.taxRate || 18],
      paymentTerms: [lpo?.paymentTerms || ''],
      notes: [lpo?.notes || ''],
      items: this.fb.array(
        lpo?.items?.length
          ? lpo.items.map((i: any) => this.createItemGroup(i))
          : [this.createItemGroup()],
      ),
    });

    // ── When RN is selected, auto-populate items from RN ──
    this.form.get('requisitionId')?.valueChanges.subscribe((rnId) => {
      if (!rnId) {
        // Clear items back to one empty row when RN is cleared
        while (this.itemsArray.length) this.itemsArray.removeAt(0);
        this.itemsArray.push(this.createItemGroup());
        return;
      }
      // Fetch full RN with items
      this.projectSvc.getRequisition(this.projectId, rnId).subscribe({
        next: (res: any) => {
          const rn = res.data?.requisition || res.data;
          if (rn?.items?.length) {
            // Clear existing items and populate from RN
            while (this.itemsArray.length) this.itemsArray.removeAt(0);
            rn.items.forEach((item: any) => {
              // Find product by name to get productId
              const product = this.products.find(
                (p) => p.name === item.description,
              );
              this.itemsArray.push(
                this.fb.group({
                  productId: [item.productId || product?.id || null],
                  description: [item.description, Validators.required],
                  unit: [item.unit || ''],
                  quantity: [
                    item.quantityOrdered,
                    [Validators.required, Validators.min(0.01)],
                  ],
                  requisitionItemId: [item.id],
                  notes: [item.notes || ''],
                }),
              );
            });
            // Set delivery address from RN site location
            if (rn.siteLocation && !this.form.get('deliveryAddress')?.value) {
              this.form.get('deliveryAddress')?.setValue(rn.siteLocation);
            }
          }
        },
      });
    });

    this.form.get('taxRate')?.valueChanges.subscribe((v) => {
      this.taxRate = parseFloat(v) || 18;
    });
  }

  createItemGroup(item?: any) {
    const group = this.fb.group({
      productId: [item?.productId || null],
      description: [item?.description || '', Validators.required],
      unit: [item?.unit || ''],
      quantity: [
        item?.quantity || '',
        [Validators.required, Validators.min(0.01)],
      ],
      requisitionItemId: [item?.requisitionItemId || null],
      notes: [item?.notes || ''],
    });

    // When product selected — auto-fill description and unit (prices come at "Mark as Sent")
    group.get('productId')?.valueChanges.subscribe((productId) => {
      if (!productId) return;
      const product = this.products.find((p) => p.id === productId);
      if (product) {
        group.get('description')?.setValue(product.name, { emitEvent: false });
        group
          .get('unit')
          ?.setValue(product.uom?.name || '', { emitEvent: false });
      }
    });

    return group;
  }

  get itemsArray(): FormArray {
    return this.form.get('items') as FormArray;
  }
  addItem() {
    this.itemsArray.push(this.createItemGroup());
  }
  removeItem(i: number) {
    if (this.itemsArray.length > 1) this.itemsArray.removeAt(i);
  }
  get formTotalQty(): number {
    return this.itemsArray.controls.reduce((s, c) => s + (parseFloat(c.get('quantity')?.value) || 0), 0);
  }

  openAddForm() {
    this.editMode = false;
    this.selectedLPO = null;
    this.initForm();
    this.view = 'form';
  }
  openEditForm(lpo: any) {
    this.editMode = true;
    this.selectedLPO = lpo;
    this.initForm(lpo);
    this.view = 'form';
  }

  async onSubmit() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const val = { ...this.form.value, taxRate: this.taxRate };
    // Linganisha na Material Budget kabla ya kuhifadhi
    const ok = await this.budgetGuard.confirm(this.projectId, val.items || [], {
      label: 'LPO',
      excludeLpoId: this.editMode ? this.selectedLPO?.id : undefined,
    });
    if (!ok) return;
    this.saving = true;
    const call =
      this.editMode && this.selectedLPO
        ? this.projectSvc.updateLpo(this.projectId, this.selectedLPO.id, val)
        : this.projectSvc.createLpo(this.projectId, val);
    call.subscribe({
      next: (res: any) => {
        this.saving = false;
        this.loadLpos();
        const id = this.editMode
          ? this.selectedLPO.id
          : res.data?.lpo?.id || res.data?.id;
        if (id) this.loadDetail(id);
        Swal.fire({
          icon: 'success',
          title: this.editMode ? 'LPO Updated!' : 'LPO Created!',
          timer: 1500,
          showConfirmButton: false,
        });
      },
      error: (err: any) => {
        this.saving = false;
        Swal.fire('Error', err?.error?.message || 'Failed.', 'error');
      },
    });
  }

  openFromRNView() {
    this.selectedRN = null;
    this.rnForm = this.fb.group({
      requisitionId: ['', Validators.required],
      supplierId: ['', Validators.required],
      activityId: ['', Validators.required],
      deliveryDate: [''],
      taxRate: [18],
      paymentTerms: [''],
      notes: [''],
    });

    // Listen for RN selection
    this.rnForm.get('requisitionId')?.valueChanges.subscribe((rnId) => {
      if (rnId) {
        this.onRNSelect(rnId);
      } else {
        // Clear selected RN
        this.selectedRN = null;
      }
    });

    this.view = 'from-rn';
  }

  onRNSelect(rnId: string) {
    // Fetch full RN with items
    this.projectSvc.getRequisition(this.projectId, rnId).subscribe({
      next: (res: any) => {
        this.selectedRN = res.data?.requisition || res.data;
      },
    });
  }

  async onSubmitFromRN() {
    if (this.rnForm.invalid) {
      this.rnForm.markAllAsTouched();
      return;
    }
    const val = this.rnForm.value;
    const ok = await this.budgetGuard.confirm(
      this.projectId,
      (this.selectedRN?.items || []).map((i: any) => ({
        productId: i.productId,
        description: i.description,
        quantity: i.quantityOrdered,
      })),
      { label: 'LPO' },
    );
    if (!ok) return;
    this.saving = true;
    this.projectSvc
      .createLpoFromRequisition(this.projectId, val.requisitionId, {
        supplierId: val.supplierId,
        activityId: val.activityId,
        deliveryDate: val.deliveryDate,
        paymentTerms: val.paymentTerms,
        notes: val.notes,
      })
      .subscribe({
        next: (res: any) => {
          this.saving = false;
          this.loadLpos();
          this.loadDetail(res.data?.lpo?.id);
          Swal.fire({
            icon: 'success',
            title: 'LPO Created from RN!',
            timer: 1500,
            showConfirmButton: false,
          });
        },
        error: (err: any) => {
          this.saving = false;
          Swal.fire('Error', err?.error?.message || 'Failed.', 'error');
        },
      });
  }

  submitLpo(lpo: any) {
    Swal.fire({
      title: 'Submit LPO?',
      text: `Submit ${lpo.lpoNo}?`,
      input: 'textarea',
      inputPlaceholder: 'Optional comment...',
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Submit!',
    }).then((r) => {
      if (r.isConfirmed) {
        this.actionLoading = true;
        this.projectSvc
          .submitLpo(this.projectId, lpo.id, { comment: r.value })
          .subscribe({
            next: () => {
              this.actionLoading = false;
              this.loadDetail(lpo.id);
              this.loadLpos();
              Swal.fire({
                icon: 'success',
                title: 'Submitted!',
                timer: 1500,
                showConfirmButton: false,
              });
            },
            error: (err: any) => {
              this.actionLoading = false;
              Swal.fire('Error', err?.error?.message || 'Failed.', 'error');
            },
          });
      }
    });
  }

  approveLpo(lpo: any) {
    Swal.fire({
      title: 'Approve LPO?',
      input: 'textarea',
      inputPlaceholder: 'Approval comment...',
      icon: 'success',
      showCancelButton: true,
      confirmButtonText: 'Approve!',
      confirmButtonColor: '#16a34a',
    }).then((r) => {
      if (r.isConfirmed) {
        this.actionLoading = true;
        this.projectSvc
          .approveLpo(this.projectId, lpo.id, { comment: r.value })
          .subscribe({
            next: (res: any) => {
              this.actionLoading = false;
              this.loadDetail(lpo.id);
              this.loadLpos();
              // more approval levels to go (Workflow Settings) → not approved yet
              if (res?.data?.approvalProgress) { Swal.fire({ icon: 'info', title: 'Approval recorded', text: res.message, timer: 2600, showConfirmButton: false }); return; }
              Swal.fire({
                icon: 'success',
                title: 'Approved!',
                timer: 1500,
                showConfirmButton: false,
              });
            },
            error: (err: any) => {
              this.actionLoading = false;
              Swal.fire('Error', err?.error?.message || 'Failed.', 'error');
            },
          });
      }
    });
  }

  /** "Mark as Sent" — enter the supplier's unit prices first */
  sendLpo(lpo: any) {
    this.openPriceModal(lpo, 'send');
  }

  editPrices(lpo: any) {
    this.openPriceModal(lpo, 'edit');
  }

  canEditPrices(l: any) {
    // after sending; before that, prices are entered in the Send step itself
    return ['sent', 'partial', 'received'].includes(l?.status) && this.act(l, 'prices');
  }

  private openPriceModal(lpo: any, mode: 'send' | 'edit') {
    const items = [...(lpo.items || [])].sort((a: any, b: any) => (a.serialNo || 0) - (b.serialNo || 0));
    this.priceModal = {
      open: true,
      mode,
      taxRate: lpo.taxRate != null ? +lpo.taxRate : 18,
      comment: '',
      rows: items.map((i: any) => {
        // existing price, else the product's catalogue price as a starting point
        const catalogue = this.products.find((p) => p.id === i.productId)?.unitPrice;
        const price = +i.unitPrice > 0 ? +i.unitPrice : +catalogue > 0 ? +catalogue : null;
        return { id: i.id, serialNo: i.serialNo, description: i.description, unit: i.unit, quantity: +i.quantity || 0, unitPrice: price };
      }),
    };
  }

  closePriceModal() {
    if (!this.savingPrices) this.priceModal.open = false;
  }

  priceRowAmount(r: any): number {
    return (+r.quantity || 0) * (+r.unitPrice || 0);
  }
  get priceSubtotal(): number {
    return this.priceModal.rows.reduce((s, r) => s + this.priceRowAmount(r), 0);
  }
  get priceTax(): number {
    return (this.priceSubtotal * (+this.priceModal.taxRate || 0)) / 100;
  }
  get priceTotal(): number {
    return this.priceSubtotal + this.priceTax;
  }
  get pricesComplete(): boolean {
    return this.priceModal.rows.length > 0 && this.priceModal.rows.every((r) => +r.unitPrice > 0);
  }

  savePrices() {
    if (!this.pricesComplete || this.savingPrices) return;
    const lpo = this.selectedLPO;
    const prices: Record<string, number> = {};
    this.priceModal.rows.forEach((r) => (prices[r.id] = +r.unitPrice));
    const body = { prices, taxRate: +this.priceModal.taxRate || 0, comment: this.priceModal.comment || undefined };
    const send = this.priceModal.mode === 'send';
    this.savingPrices = true;
    (send ? this.projectSvc.sendLpo(this.projectId, lpo.id, body) : this.projectSvc.updateLpoPrices(this.projectId, lpo.id, body)).subscribe({
      next: () => {
        this.savingPrices = false;
        this.priceModal.open = false;
        this.loadDetail(lpo.id);
        this.loadLpos();
        Swal.fire({ icon: 'success', title: send ? 'Sent to supplier!' : 'Prices updated', timer: 1500, showConfirmButton: false });
      },
      error: (err: any) => {
        this.savingPrices = false;
        Swal.fire('Error', err?.error?.message || 'Failed.', 'error');
      },
    });
  }

  // ── Preview / export ────────────────────────────────────────────────────
  async openPreview() {
    if (!this.selectedLPO) return;
    this.previewOpen = true;
    this.previewLoading = true;
    try {
      this.revokePreview();
      this.previewRawUrl = await buildLpoPdfUrl(this.selectedLPO);
      this.previewUrl = this.sanitizer.bypassSecurityTrustResourceUrl(this.previewRawUrl);
    } catch (e: any) {
      this.previewOpen = false;
      Swal.fire('Error', e?.message || 'Could not build the LPO preview.', 'error');
    } finally {
      this.previewLoading = false;
    }
  }

  closePreview() {
    this.previewOpen = false;
    this.revokePreview();
  }

  private revokePreview() {
    if (this.previewRawUrl) URL.revokeObjectURL(this.previewRawUrl);
    this.previewRawUrl = null;
    this.previewUrl = null;
  }

  async exportPdf() {
    if (!this.selectedLPO || this.exporting) return;
    this.exporting = 'pdf';
    try {
      await downloadLpoPdf(this.selectedLPO);
    } finally {
      this.exporting = '';
    }
  }

  exportExcel() {
    if (!this.selectedLPO || this.exporting) return;
    this.exporting = 'excel';
    try {
      downloadLpoExcel(this.selectedLPO);
    } finally {
      this.exporting = '';
    }
  }

  openReceiveModal() {
    this.showReceiveModal = true;
  }
  closeReceiveModal() {
    this.showReceiveModal = false;
  }

  receiveLpo() {
    this.receiving = true;
    this.projectSvc
      .receiveLpo(this.projectId, this.selectedLPO.id, {
        comment: this.receivingComment || 'Goods received.',
        receivedItems: this.receiveItems.map((i) => ({
          id: i.id,
          quantityReceived: i.quantityReceived,
        })),
      })
      .subscribe({
        next: (res: any) => {
          this.receiving = false;
          this.closeReceiveModal();
          this.loadDetail(this.selectedLPO.id);
          this.loadLpos();
          Swal.fire({
            icon: 'success',
            title:
              res.data?.status === 'received'
                ? 'All Items Received!'
                : 'Partial Delivery Recorded',
            timer: 2000,
            showConfirmButton: false,
          });
        },
        error: (err: any) => {
          this.receiving = false;
          Swal.fire('Error', err?.error?.message || 'Failed.', 'error');
        },
      });
  }

  cancelLpo(lpo: any) {
    Swal.fire({
      title: 'Cancel LPO?',
      input: 'textarea',
      inputPlaceholder: 'Reason...',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      confirmButtonText: 'Cancel LPO',
    }).then((r) => {
      if (r.isConfirmed)
        this.projectSvc
          .cancelLpo(this.projectId, lpo.id, { reason: r.value })
          .subscribe({
            next: () => {
              this.loadDetail(lpo.id);
              this.loadLpos();
              Swal.fire({
                icon: 'success',
                title: 'Cancelled!',
                timer: 1500,
                showConfirmButton: false,
              });
            },
            error: (err: any) =>
              Swal.fire('Error', err?.error?.message || 'Failed.', 'error'),
          });
    });
  }

  deleteLpo(lpo: any) {
    Swal.fire({
      title: 'Delete LPO?',
      text: `Delete ${lpo.lpoNo}?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      confirmButtonText: 'Yes, delete!',
    }).then((r) => {
      if (r.isConfirmed)
        this.projectSvc.deleteLpo(this.projectId, lpo.id).subscribe({
          next: () => {
            this.view = 'list';
            this.loadLpos();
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

  addComment() {
    if (!this.commentText.trim()) return;
    this.addingComment = true;
    this.projectSvc
      .addLpoComment(this.projectId, this.selectedLPO.id, {
        comment: this.commentText,
        isInternal: this.isInternalComment,
      })
      .subscribe({
        next: () => {
          this.addingComment = false;
          this.commentText = '';
          this.isInternalComment = false;
          this.loadDetail(this.selectedLPO.id);
        },
        error: () => {
          this.addingComment = false;
        },
      });
  }

  getStatusClass(s: string): string {
    const m: any = {
      draft: 'lpo-draft',
      submitted: 'lpo-submitted',
      approved: 'lpo-approved',
      sent: 'lpo-sent',
      partial: 'lpo-partial',
      received: 'lpo-received',
      invoiced: 'lpo-invoiced',
      paid: 'lpo-paid',
      cancelled: 'lpo-cancelled',
    };
    return m[s] || 'lpo-draft';
  }
  getStatusIcon(s: string): string {
    const m: any = {
      draft: 'fa-edit',
      submitted: 'fa-paper-plane',
      approved: 'fa-check-circle',
      sent: 'fa-truck',
      partial: 'fa-truck-loading',
      received: 'fa-check-double',
      invoiced: 'fa-file-invoice',
      paid: 'fa-money-check',
      cancelled: 'fa-ban',
    };
    return m[s] || 'fa-edit';
  }
  getCommentColor(step: string): string {
    const m: any = {
      submitted: '#1a56db',
      approved: '#16a34a',
      sent: '#0891b2',
      partial: '#ea580c',
      received: '#059669',
      cancelled: '#6b7280',
      created: '#7c3aed',
    };
    return m[step] || '#9ca3af';
  }
  formatCurrency(n: number): string {
    return new Intl.NumberFormat('sw-TZ', {
      style: 'currency',
      currency: 'TZS',
      maximumFractionDigits: 0,
    }).format(n || 0);
  }
  // Buttons come from the API (`myActions`): right status + this user's step
  // permission + creator rules. Admins get every step.
  private act(l: any, action: string): boolean {
    return Array.isArray(l?.myActions) && l.myActions.includes(action);
  }
  canSubmit(l: any) { return this.act(l, 'submit'); }
  canApprove(l: any) { return this.act(l, 'approve'); }
  canSend(l: any) { return this.act(l, 'send'); }
  canReceive(l: any) { return this.act(l, 'receive'); }
  canEdit(l: any) { return this.act(l, 'edit'); }
  canDelete(l: any) { return this.act(l, 'delete'); }
  canCancel(l: any) { return this.act(l, 'cancel'); }

  /** LPOs waiting for MY step */
  isMyTurn(l: any): boolean {
    return ['submit', 'approve', 'send', 'receive'].some((a) => this.act(l, a));
  }
  get myTurnCount(): number {
    return this.lpos.filter((l) => this.isMyTurn(l)).length;
  }
  toggleMyTurn(): void {
    this.myTurnOnly = !this.myTurnOnly;
    this.applyFilters();
  }
  changePage(p: number) {
    if (p >= 1 && p <= this.totalPages) this.currentPage = p;
  }
  getPages(): number[] {
    return Array.from({ length: this.totalPages }, (_, i) => i + 1);
  }
  get f() {
    return this.form?.controls;
  }
  get rf() {
    return this.rnForm?.controls;
  }
  get Math() {
    return Math;
  }
}
