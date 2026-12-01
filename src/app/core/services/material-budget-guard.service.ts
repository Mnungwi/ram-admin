import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import Swal from 'sweetalert2';
import { FinanceService } from './domain.services';

export interface BudgetCheckItem {
  productId?: string | null;
  description?: string;
  quantity: number | string;
  unitPrice?: number | string;
}

/**
 * Inalinganisha items za Requisition/LPO na Material Budget ya project kabla ya kuhifadhi.
 *  - ok / hakuna budget  → inaendelea moja kwa moja
 *  - warning (≥ 75%)     → tahadhari, mtumiaji anaamua kuendelea
 *  - exceeded (> 100%)   → onyo kali, lazima athibitishe kuendelea
 *  - unbudgeted          → material isiyo kwenye budget, mtumiaji anaamua
 */
@Injectable({ providedIn: 'root' })
export class MaterialBudgetGuardService {
  constructor(private financeSvc: FinanceService) {}

  async confirm(
    projectId: string,
    items: BudgetCheckItem[],
    opts: { label: string; excludeLpoId?: string } = { label: 'document' },
  ): Promise<boolean> {
    const payload = (items || [])
      .filter((i) => i?.productId && +i.quantity > 0)
      .map((i) => ({
        productId: i.productId,
        description: i.description,
        quantity: +i.quantity,
        unitPrice: +(i.unitPrice || 0),
      }));
    if (!payload.length) return true;

    let data: any;
    try {
      const res: any = await firstValueFrom(
        this.financeSvc.checkMaterialBudget(projectId, { items: payload, excludeLpoId: opts.excludeLpoId }),
      );
      data = res?.data;
    } catch {
      return true; // ukaguzi usizuie kazi kama API imeshindwa
    }
    if (!data?.hasBudget || data.overall === 'ok') return true;

    const flagged = (data.results || []).filter((r: any) => r.level !== 'ok');
    const exceeded = flagged.some((r: any) => r.level === 'exceeded');
    const warnPct = data.warningPct || 75;

    const title = exceeded
      ? 'Material budget exceeded'
      : data.overall === 'warning'
        ? `Material budget above ${warnPct}%`
        : 'Material not in budget';

    const r = await Swal.fire({
      icon: exceeded ? 'error' : 'warning',
      title,
      html: this.renderTable(flagged, opts.label, warnPct),
      width: 760,
      showCancelButton: true,
      confirmButtonText: exceeded ? 'Proceed anyway' : 'Continue',
      cancelButtonText: 'Go back',
      confirmButtonColor: exceeded ? '#ef4444' : '#1a56db',
      reverseButtons: true,
      focusCancel: exceeded,
    });
    return r.isConfirmed;
  }

  private renderTable(rows: any[], label: string, warnPct: number): string {
    const fmt = (n: number) => (+n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
    const esc = (s: any) =>
      String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
    const badge = (lvl: string, pct?: number) => {
      const map: any = {
        exceeded: ['#fef2f2', '#dc2626', `Over budget (${fmt(pct || 0)}%)`],
        warning: ['#fff7ed', '#ea580c', `${fmt(pct || 0)}% used`],
        unbudgeted: ['#f3f4f6', '#4b5563', 'Not in budget'],
      };
      const [bg, color, text] = map[lvl] || map.unbudgeted;
      return `<span style="background:${bg};color:${color};padding:2px 8px;border-radius:12px;font-size:11px;font-weight:600;white-space:nowrap">${text}</span>`;
    };

    const body = rows
      .map((r) => {
        if (r.level === 'unbudgeted') {
          return `<tr><td style="text-align:left">${esc(r.name)}</td><td colspan="4" style="color:#6b7280">This ${esc(label)}: ${fmt(r.proposedQty)} (${fmt(r.proposedAmount)} TZS)</td><td>${badge(r.level)}</td></tr>`;
        }
        return `<tr>
          <td style="text-align:left">${esc(r.name)}</td>
          <td>${fmt(r.budgetQty)} ${esc(r.unit)}<br><small style="color:#6b7280">${fmt(r.budgetAmount)} TZS</small></td>
          <td>${fmt(r.usedQty)}<br><small style="color:#6b7280">${fmt(r.usedAmount)} TZS</small></td>
          <td>${fmt(r.proposedQty)}<br><small style="color:#6b7280">${fmt(r.proposedAmount)} TZS</small></td>
          <td style="color:${r.balanceAmount < 0 ? '#dc2626' : '#16a34a'};font-weight:600">${fmt(r.balanceQty)}<br><small>${fmt(r.balanceAmount)} TZS</small></td>
          <td>${badge(r.level, Math.max(r.pct, r.qtyPct))}</td>
        </tr>`;
      })
      .join('');

    return `
      <div style="font-size:13px;color:#374151;margin-bottom:10px;text-align:left">
        Usage alert starts at <b>${warnPct}%</b> of the material budget. Review before saving this ${esc(label)}.
      </div>
      <div style="max-height:340px;overflow:auto">
        <table style="width:100%;border-collapse:collapse;font-size:12px;text-align:right">
          <thead><tr style="background:#f8fafc;color:#6b7280;text-transform:uppercase;font-size:10px">
            <th style="text-align:left;padding:6px">Material</th><th style="padding:6px">Budget</th><th style="padding:6px">Used</th>
            <th style="padding:6px">This ${esc(label)}</th><th style="padding:6px">Balance after</th><th style="padding:6px">Status</th>
          </tr></thead>
          <tbody>${body}</tbody>
        </table>
      </div>
      <style>.swal2-html-container td{padding:6px;border-top:1px solid #f1f5f9;vertical-align:top}</style>`;
  }
}
