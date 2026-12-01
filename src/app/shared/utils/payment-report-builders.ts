import { REPORT_COLORS, ReportSection, fmtDate } from './payment-reports';

// ============================================================================
// Majedwali ya ripoti za malipo — yanatumia data ghafi kutoka API
// (Payment, Invoice, InvoicePayment, Expense) ili Ledger na historia ya fundi
// zitoe ripoti zenye muundo mmoja.
// ============================================================================

const num = (v: any) => +v || 0;
const sum = (list: any[], f: (x: any) => number) => list.reduce((s, x) => s + f(x), 0);

const paidOf = (p: any) => (p.status === 'Paid' ? num(p.amount) : 0);

function groupBy<T>(list: T[], key: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of list) {
    const k = key(x) || '—';
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(x);
  }
  return m;
}

// ── Mafundi ────────────────────────────────────────────────────────────────

export function technicianPaymentsSection(
  payments: any[],
  opts: { showTechnician?: boolean; showProject?: boolean; title?: string } = {},
): ReportSection {
  const head = ['Date'];
  if (opts.showProject) head.push('Project');
  if (opts.showTechnician !== false) head.push('Technician');
  head.push('Work / Description', 'Activity', 'Qty × Rate', 'Amount', 'Status', 'Fingerprint');
  const moneyIdx = head.indexOf('Amount');

  const body = payments.map((p) => {
    const row: any[] = [fmtDate(p.date)];
    if (opts.showProject) row.push(p.project?.name || '—');
    if (opts.showTechnician !== false) row.push(p.paidTo?.name || '—');
    row.push(
      p.jobRate ? `${p.jobRate.title} — ${p.description}` : p.description,
      p.activity?.name || '—',
      p.jobRateId ? `${num(p.quantity).toLocaleString()} ${p.unit || ''} × ${num(p.unitRate).toLocaleString()}` : '—',
      num(p.amount),
      p.status,
      p.biometricVerified ? 'Verified' : '—',
    );
    return row;
  });
  const foot: any[] = head.map(() => '');
  foot[moneyIdx - 1] = 'Total';
  foot[moneyIdx] = sum(payments, (p) => num(p.amount));

  return {
    title: opts.title || 'Technician Payments',
    color: REPORT_COLORS.blue,
    head,
    body,
    foot,
    moneyCols: [moneyIdx],
    emptyText: 'No technician payments',
  };
}

export function byTechnicianSection(payments: any[]): ReportSection {
  const groups = groupBy(payments, (p) => p.paidTo?.name || 'Unassigned');
  const body = [...groups.entries()]
    .map(([name, list]) => {
      const total = sum(list, (p) => num(p.amount));
      const paid = sum(list, paidOf);
      return [name, list.length, total, paid, total - paid];
    })
    .sort((a: any, b: any) => b[2] - a[2]);
  const total = sum(payments, (p) => num(p.amount));
  const paid = sum(payments, paidOf);
  return {
    title: 'Summary by Technician',
    color: REPORT_COLORS.blue,
    head: ['Technician', 'Payments', 'Total', 'Paid', 'Outstanding'],
    body,
    foot: ['Total', payments.length, total, paid, total - paid],
    moneyCols: [2, 3, 4],
    emptyText: 'No technician payments',
  };
}

// ── Suppliers / Invoices ───────────────────────────────────────────────────

const invPaid = (inv: any) => num(inv.paidAmount);
const invBalance = (inv: any) => (inv.balance != null ? num(inv.balance) : num(inv.amount) - invPaid(inv));

export function invoicesSection(invoices: any[]): ReportSection {
  const body = invoices.map((inv) => [
    fmtDate(inv.date),
    inv.invoiceNo,
    inv.supplier?.name || '—',
    inv.lpo?.lpoNo || '—',
    inv.description,
    num(inv.amount),
    invPaid(inv),
    invBalance(inv),
    inv.status,
  ]);
  return {
    title: 'Supplier Invoices',
    color: REPORT_COLORS.purple,
    head: ['Date', 'Invoice No', 'Supplier', 'LPO', 'Description', 'Amount', 'Paid', 'Balance', 'Status'],
    body,
    foot: ['', '', '', '', 'Total', sum(invoices, (i) => num(i.amount)), sum(invoices, invPaid), sum(invoices, invBalance), ''],
    moneyCols: [5, 6, 7],
    emptyText: 'No supplier invoices',
  };
}

export function bySupplierSection(invoices: any[]): ReportSection {
  const groups = groupBy(invoices, (i) => i.supplier?.name || 'No supplier');
  const body = [...groups.entries()]
    .map(([name, list]) => [name, list.length, sum(list, (i) => num(i.amount)), sum(list, invPaid), sum(list, invBalance)])
    .sort((a: any, b: any) => b[2] - a[2]);
  return {
    title: 'Summary by Supplier',
    color: REPORT_COLORS.purple,
    head: ['Supplier', 'Invoices', 'Invoiced', 'Paid', 'Balance'],
    body,
    foot: ['Total', invoices.length, sum(invoices, (i) => num(i.amount)), sum(invoices, invPaid), sum(invoices, invBalance)],
    moneyCols: [2, 3, 4],
    emptyText: 'No supplier invoices',
  };
}

/** entries: [{ invoice, payment }] — historia ya malipo ya kila invoice */
export function invoicePaymentHistorySection(entries: { invoice: any; payment: any }[]): ReportSection {
  const sorted = [...entries].sort((a, b) => String(b.payment.date).localeCompare(String(a.payment.date)));
  return {
    title: 'Supplier Payment History',
    color: REPORT_COLORS.green,
    head: ['Payment Date', 'Invoice No', 'Supplier', 'Method', 'Reference', 'Recorded By', 'Amount Paid'],
    body: sorted.map(({ invoice, payment }) => [
      fmtDate(payment.date),
      invoice.invoiceNo,
      invoice.supplier?.name || '—',
      payment.method || '—',
      payment.reference || '—',
      payment.createdBy ? `${payment.createdBy.firstName} ${payment.createdBy.lastName}` : '—',
      num(payment.amount),
    ]),
    foot: ['', '', '', '', '', 'Total paid', sum(entries, (e) => num(e.payment.amount))],
    moneyCols: [6],
    emptyText: 'No payments recorded against invoices',
  };
}

// ── Expenses ───────────────────────────────────────────────────────────────

export function expensesSection(expenses: any[]): ReportSection {
  return {
    title: 'Expenses',
    color: REPORT_COLORS.amber,
    head: ['Date', 'Category', 'Description', 'Activity', 'Amount'],
    body: expenses.map((e) => [fmtDate(e.date), e.category?.name || '—', e.description, e.activity?.name || '—', num(e.amount)]),
    foot: ['', '', '', 'Total', sum(expenses, (e) => num(e.amount))],
    moneyCols: [4],
    emptyText: 'No expenses',
  };
}

export function byCategorySection(expenses: any[]): ReportSection {
  const groups = groupBy(expenses, (e) => e.category?.name || 'Uncategorised');
  const body = [...groups.entries()]
    .map(([name, list]) => [name, list.length, sum(list, (e) => num(e.amount))])
    .sort((a: any, b: any) => b[2] - a[2]);
  return {
    title: 'Summary by Expense Category',
    color: REPORT_COLORS.amber,
    head: ['Category', 'Entries', 'Total'],
    body,
    foot: ['Total', expenses.length, sum(expenses, (e) => num(e.amount))],
    moneyCols: [2],
    emptyText: 'No expenses',
  };
}

// ── Other payments (vibali, ada, umeme/maji, consultant...) ───────────────────

export function otherPaymentsSection(list: any[]): ReportSection {
  return {
    title: 'Other Payments',
    color: [13, 148, 136],
    head: ['Date', 'Voucher', 'Category', 'Payee', 'Description', 'Method / Ref', 'Amount'],
    body: list.map((o) => [
      fmtDate(o.date),
      o.voucherNo,
      o.category,
      o.payee,
      o.description,
      [o.method, o.reference].filter(Boolean).join(' · ') || '—',
      num(o.amount),
    ]),
    foot: ['', '', '', '', '', 'Total', sum(list, (o) => num(o.amount))],
    moneyCols: [6],
    emptyText: 'No other payments',
  };
}

export function byOtherCategorySection(list: any[]): ReportSection {
  const groups = groupBy(list, (o) => o.category || 'Other');
  const body = [...groups.entries()]
    .map(([name, rows]) => [name, rows.length, sum(rows, (o) => num(o.amount))])
    .sort((a: any, b: any) => b[2] - a[2]);
  return {
    title: 'Other Payments by Category',
    color: [13, 148, 136],
    head: ['Category', 'Payments', 'Total'],
    body,
    foot: ['Total', list.length, sum(list, (o) => num(o.amount))],
    moneyCols: [2],
    emptyText: 'No other payments',
  };
}

export const totals = {
  technician: (p: any[]) => ({ total: sum(p, (x) => num(x.amount)), paid: sum(p, paidOf) }),
  invoices: (i: any[]) => ({ total: sum(i, (x) => num(x.amount)), paid: sum(i, invPaid), balance: sum(i, invBalance) }),
  expenses: (e: any[]) => sum(e, (x) => num(x.amount)),
  other: (o: any[]) => sum(o, (x) => num(x.amount)),
};
