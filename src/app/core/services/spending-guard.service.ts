import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import Swal from 'sweetalert2';
import { FinanceService } from './domain.services';

export interface SpendingCheckRequest {
  activityId?: string | null;
  amount: number;
  excludePaymentId?: string;
  excludeExpenseId?: string;
  excludeInvoiceId?: string;
  excludeOtherPaymentId?: string;
}

/**
 * Kabla ya kurekodi/kulipa malipo (fundi, expense, invoice) — linganisha na budget
 * ya activity na ya project nzima, kisha mtumiaji athibitishe (Confirm) au akatae (Reject).
 *  - ok (< 75%)        → muhtasari mfupi, Confirm/Reject
 *  - warning (≥ 75%)   → tahadhari ya rangi ya machungwa
 *  - exceeded (> 100%) → onyo jekundu, lazima athibitishe "Confirm anyway"
 *  - unbudgeted        → activity haina budget
 */
@Injectable({ providedIn: 'root' })
export class SpendingGuardService {
  constructor(private financeSvc: FinanceService) {}

  async confirm(
    projectId: string,
    req: SpendingCheckRequest,
    opts: { label: string; payee?: string; action?: string },
  ): Promise<boolean> {
    if (!(+req.amount > 0)) return true;

    const fmt = (n: number) => (+n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });

    let data: any;
    let failReason = '';
    try {
      const res: any = await firstValueFrom(this.financeSvc.checkSpending(projectId, req));
      data = res?.data;
    } catch (err: any) {
      // Ukaguzi ukishindwa, bado tunauliza mtumiaji athibitishe kiasi — na tunaonyesha sababu
      data = null;
      failReason =
        err?.error?.message ||
        (err?.status === 0 ? 'The server could not be reached.' : err?.status ? `Server error (${err.status}).` : err?.message || '');
    }

    // Kiasi kisicho cha kawaida — zuia kabisa (hakuna Confirm)
    if (data?.overall === 'invalid') {
      const e = (s: any) =>
        String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
      await Swal.fire({
        icon: 'error',
        title: 'Amount looks wrong',
        html: `<div style="font-size:14px">${e(opts.label)}${opts.payee ? ` to <b>${e(opts.payee)}</b>` : ''}:
               <b>${fmt(req.amount)} TZS</b></div>
               <div style="margin-top:8px;color:#b91c1c">${e(data.message || 'This amount is unrealistically large.')}</div>
               <div style="margin-top:8px;font-size:12px;color:#6b7280">Edit the payment and correct the quantity / rate / amount.</div>`,
        confirmButtonText: 'OK',
      });
      return false;
    }
    const esc = (s: any) =>
      String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

    const overall: string = data?.overall || 'ok';
    const warnPct = data?.warningPct || 75;
    const action = opts.action || 'record';

    const icon = overall === 'exceeded' ? 'error' : overall === 'warning' || overall === 'unbudgeted' ? 'warning' : 'question';
    const title =
      overall === 'exceeded'
        ? 'This payment exceeds the budget'
        : overall === 'warning'
          ? `Budget usage above ${warnPct}%`
          : overall === 'unbudgeted'
            ? 'No budget set for this activity'
            : `Confirm ${opts.label}`;

    const badge = (lvl: string, pct: number | null) => {
      const map: any = {
        ok: ['#f0fdf4', '#16a34a', `${fmt(pct || 0)}% used`],
        warning: ['#fff7ed', '#ea580c', `${fmt(pct || 0)}% used`],
        exceeded: ['#fef2f2', '#dc2626', `Over budget (${fmt(pct || 0)}%)`],
        unbudgeted: ['#f3f4f6', '#4b5563', 'No budget'],
      };
      const [bg, color, text] = map[lvl] || map.unbudgeted;
      return `<span style="background:${bg};color:${color};padding:2px 8px;border-radius:12px;font-size:11px;font-weight:600;white-space:nowrap">${text}</span>`;
    };
    const bar = (pct: number | null, lvl: string) => {
      const w = Math.min(100, Math.max(0, pct || 0));
      const color = lvl === 'exceeded' ? '#ef4444' : lvl === 'warning' ? '#f59e0b' : '#22c55e';
      return `<div style="height:6px;background:#e5e7eb;border-radius:3px;margin-top:4px"><div style="height:6px;width:${w}%;background:${color};border-radius:3px"></div></div>`;
    };

    const rows = (data?.checks || [])
      .map((c: any) =>
        c.level === 'unbudgeted'
          ? `<tr><td style="text-align:left"><b>${esc(c.label)}</b><div style="font-size:11px;color:#6b7280">${c.scope === 'activity' ? 'Activity' : 'Project'}</div></td>
              <td colspan="4" style="color:#6b7280;text-align:left">No budget has been set — add it under Finance → Budget.</td><td>${badge(c.level, null)}</td></tr>`
          : `<tr>
              <td style="text-align:left"><b>${esc(c.label)}</b><div style="font-size:11px;color:#6b7280">${c.scope === 'activity' ? 'Activity budget' : 'Project budget'}</div></td>
              <td>${fmt(c.budget)}</td>
              <td>${fmt(c.used)}<div style="font-size:10px;color:#6b7280">paid ${fmt(c.spent)} · awaiting payment ${fmt(c.committed)}</div></td>
              <td><b>${fmt(c.amount)}</b></td>
              <td style="color:${c.balanceAfter < 0 ? '#dc2626' : '#16a34a'};font-weight:600">${fmt(c.balanceAfter)}</td>
              <td>${badge(c.level, c.pct)}${bar(c.pct, c.level)}</td>
            </tr>`,
      )
      .join('');

    const html = `
      <div style="text-align:left;font-size:13px;color:#374151;margin-bottom:10px">
        ${esc(opts.label)}${opts.payee ? ` to <b>${esc(opts.payee)}</b>` : ''}: <b style="font-size:15px">${fmt(req.amount)} TZS</b>
      </div>
      ${
        data
          ? `<div style="max-height:320px;overflow:auto">
        <table style="width:100%;border-collapse:collapse;font-size:12px;text-align:right">
          <thead><tr style="background:#f8fafc;color:#6b7280;text-transform:uppercase;font-size:10px">
            <th style="text-align:left;padding:6px">Budget</th><th style="padding:6px">Amount</th><th style="padding:6px">Used so far</th>
            <th style="padding:6px">This payment</th><th style="padding:6px">Balance after</th><th style="padding:6px;min-width:120px">Status</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`
          : `<div style="color:#b45309;font-size:12px">Budget check could not be completed${failReason ? `: <b>${esc(failReason)}</b>` : '.'} Confirm only if this amount is correct.</div>`
      }
      <style>.swal2-html-container td{padding:6px;border-top:1px solid #f1f5f9;vertical-align:top}</style>`;

    const r = await Swal.fire({
      icon: icon as any,
      title,
      html,
      width: 820,
      showCancelButton: true,
      confirmButtonText: overall === 'exceeded' ? `Confirm anyway` : `Confirm & ${action}`,
      cancelButtonText: 'Reject',
      confirmButtonColor: overall === 'exceeded' ? '#ef4444' : '#16a34a',
      cancelButtonColor: '#6b7280',
      reverseButtons: true,
      focusCancel: overall === 'exceeded' || overall === 'warning',
    });
    return r.isConfirmed;
  }
}
