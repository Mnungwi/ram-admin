import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import * as XLSX from 'xlsx';
import { FinanceService } from '../../../core/services/domain.services';

/**
 * Stock card for one material in a project:
 *  - a simple step summary (budget → ordered → received → issued → in store)
 *  - "Stock in / out": every movement into and out of the project store with
 *    the running balance, who did it and who received the goods
 *  - "Requests & orders": the requisitions and LPOs behind those movements
 */
@Component({
  selector: 'app-material-transactions',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './material-transactions.component.html',
  styleUrls: ['./material-transactions.component.css'],
})
export class MaterialTransactionsComponent implements OnChanges {
  @Input() projectId = '';
  /** Opens the panel when set */
  @Input() productId: string | null = null;
  @Output() closed = new EventEmitter<void>();

  loading = false;
  error = '';
  data: any = null;
  tab: 'stock' | 'docs' = 'stock';

  /** store movements, oldest first (running balance reads top → bottom) */
  moves: any[] = [];
  /** requisitions + LPOs, oldest first */
  docs: any[] = [];

  constructor(private financeSvc: FinanceService) {}

  ngOnChanges(ch: SimpleChanges): void {
    if ((ch['productId'] || ch['projectId']) && this.productId && this.projectId) this.load();
  }

  @HostListener('document:keydown.escape')
  onEsc(): void {
    if (this.productId) this.close();
  }

  load(): void {
    this.loading = true;
    this.error = '';
    this.data = null;
    this.tab = 'stock';
    this.financeSvc.getMaterialTransactions(this.projectId, this.productId!).subscribe({
      next: (res: any) => {
        this.data = res.data;
        const ev: any[] = this.data?.events || [];
        this.moves = ev.filter((e) => e.kind === 'in' || e.kind === 'out');
        this.docs = ev.filter((e) => e.kind === 'requested' || e.kind === 'ordered');
        this.loading = false;
      },
      error: (err: any) => {
        this.error = err?.error?.message || 'Could not load the transactions.';
        this.loading = false;
      },
    });
  }

  close(): void {
    this.closed.emit();
  }

  get unit(): string {
    return this.data?.product?.unit || '';
  }

  get totalIn(): number {
    return this.moves.filter((m) => m.kind === 'in').reduce((s, m) => s + (+m.qty || 0), 0);
  }

  get totalOut(): number {
    return this.moves.filter((m) => m.kind === 'out').reduce((s, m) => s + (+m.qty || 0), 0);
  }

  /** What happened, in plain words */
  what(e: any): string {
    switch (e.kind) {
      case 'requested': return 'Requisition (request for material)';
      case 'ordered': return 'LPO (order to supplier)';
      case 'in': return e.transactionType === 'lpo_receive' || e.transactionType === 'direct_receive' ? 'Received from supplier' : e.label;
      case 'out': return e.transactionType === 'worker_issue' ? 'Given to worker' : e.transactionType === 'rn_issue' ? 'Issued to site' : e.label;
    }
    return '';
  }

  /** The other party: who got it (out) or where it came from (in) */
  party(e: any): string {
    if (e.kind === 'out') return e.givenTo?.name || e.site || '—';
    if (e.kind === 'in') return e.supplier?.name || '—';
    return '—';
  }

  fmt(n: any): string {
    return (Number(n) || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
  }

  date(d: any): string {
    return new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  time(e: any): string {
    return new Date(e.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  }

  statusCls(s: string): string {
    if (['approved', 'issued', 'completed', 'received', 'paid', 'invoiced'].includes(s)) return 'ok';
    if (['rejected', 'cancelled'].includes(s)) return 'bad';
    if (['partial', 'sent', 'reviewed', 'submitted'].includes(s)) return 'mid';
    return 'neutral';
  }

  exportExcel(): void {
    if (!this.data) return;
    const wb = XLSX.utils.book_new();
    const stock = this.moves.map((m) => ({
      Date: this.date(m.at),
      Time: this.time(m),
      'What happened': this.what(m),
      Document: m.ref || '',
      In: m.kind === 'in' ? +m.qty : '',
      Out: m.kind === 'out' ? +m.qty : '',
      'Balance in store': +m.balanceAfter,
      Unit: this.unit,
      'Done by': (m.kind === 'in' ? m.receivedBy?.name : m.issuedBy?.name) || '',
      'Given to / From': this.party(m),
      Site: m.site || '',
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(stock), 'Stock in-out');
    const docs = this.docs.map((d) => ({
      Date: this.date(d.date),
      Document: d.ref,
      Type: d.kind === 'requested' ? 'Requisition' : 'LPO',
      Quantity: +d.qty,
      Unit: d.unit || this.unit,
      Status: d.status,
      'Requested / ordered by': (d.kind === 'requested' ? d.requestedBy?.name : d.preparedBy?.name) || '',
      'Approved by': d.approvedBy?.name || '',
      Supplier: d.supplier?.name || '',
      Site: d.site || '',
      'Unit price': d.unitPrice ?? '',
      Amount: d.amount ?? '',
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(docs), 'Requests & orders');
    const safe = String(this.data.product.name || 'material').replace(/[^a-z0-9]+/gi, '-').toLowerCase();
    XLSX.writeFile(wb, `stock-card-${safe}.xlsx`);
  }
}
