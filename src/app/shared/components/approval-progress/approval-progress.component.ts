import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

export interface ApprovalProgress {
  total: number;
  approved: number;
  waitingFor: string | null;
  levels: { name: string; approvedBy: string | null; approvedAt: string | null }[];
}

// Small badge under a document's status while it waits for several approval
// levels (API field `approvalProgress`, set up in Administration → Workflow
// Settings). Hover shows who approved each level.
@Component({
  selector: 'app-approval-progress',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (progress && progress.total > 1) {
      <span class="ap-badge" [title]="tooltip()">
        <i class="fa fa-list-check me-1"></i>{{ progress.approved }}/{{ progress.total }}
        @if (progress.waitingFor) { · waiting: {{ progress.waitingFor }} }
      </span>
    }
  `,
  styles: [`
    .ap-badge { display: inline-block; margin-top: 4px; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600;
      background: #fff7ed; color: #c2410c; border: 1px solid #fed7aa; white-space: nowrap; }
  `],
})
export class ApprovalProgressComponent {
  @Input() progress: ApprovalProgress | null | undefined;

  tooltip(): string {
    return (this.progress?.levels || [])
      .map((l, i) => `${i + 1}. ${l.name}: ${l.approvedBy ? 'approved by ' + l.approvedBy : 'pending'}`)
      .join('\n');
  }
}
