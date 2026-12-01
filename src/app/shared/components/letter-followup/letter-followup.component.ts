import { Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import Swal from 'sweetalert2';
import { LetterService } from '../../../core/services/domain.services';
import { AuthService } from '../../../core/services/auth.service';
import { AttachmentsComponent } from '../attachments/attachments.component';

/**
 * Two cards for a letter, used on /letters/:id and in the project Letters tab:
 *  1. Follow-up — due date of an urgent letter, overdue warning, "Mark action
 *     taken" (stops the automatic alerts + closes the calendar event).
 *  2. Dispatch — when / how the letter left the office and who received it,
 *     plus the dispatched copy (signed/stamped copy, courier slip…), which can
 *     be attached any time after sending.
 */
@Component({
  selector: 'app-letter-followup',
  standalone: true,
  imports: [CommonModule, FormsModule, AttachmentsComponent],
  templateUrl: './letter-followup.component.html',
  styleUrls: ['./letter-followup.component.css'],
})
export class LetterFollowupComponent implements OnChanges {
  @Input() letter: any;
  /** emits the updated letter so the host can refresh its view */
  @Output() changed = new EventEmitter<any>();

  readonly methods = ['Hand delivery', 'Courier', 'Post (EMS)', 'Email', 'Dispatch book', 'Other'];

  // follow-up
  editingDue = false;
  dueInput = '';
  actionOpen = false;
  actionNote = '';
  savingFollowUp = false;

  // dispatch
  editingDispatch = false;
  dispatch = { dispatchedAt: '', dispatchMethod: '', dispatchReceivedBy: '', dispatchNote: '' };
  savingDispatch = false;

  constructor(private svc: LetterService, public auth: AuthService) {}

  ngOnChanges(): void {
    if (!this.letter) return;
    this.dueInput = this.letter.dueDate || '';
    this.dispatch = {
      dispatchedAt: this.letter.dispatchedAt || '',
      dispatchMethod: this.letter.dispatchMethod || '',
      dispatchReceivedBy: this.letter.dispatchReceivedBy || '',
      dispatchNote: this.letter.dispatchNote || '',
    };
  }

  /** follow-up / dispatch edits: the letter's writer or a sender (API `myActions`) */
  get canEdit(): boolean {
    return Array.isArray(this.letter?.myActions) && this.letter.myActions.includes('track');
  }

  get isUrgent(): boolean {
    return this.letter?.priority === 'urgent';
  }

  get status(): 'none' | 'pending' | 'overdue' | 'done' {
    const l = this.letter;
    if (!l || l.followUpStatus === 'none' || !l.dueDate) return 'none';
    if (l.followUpStatus === 'done') return 'done';
    return this.daysLeft < 0 ? 'overdue' : 'pending';
  }

  /** days until the due date (negative = overdue) */
  get daysLeft(): number {
    if (!this.letter?.dueDate) return 0;
    const due = new Date(this.letter.dueDate + 'T00:00:00').getTime();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.round((due - today.getTime()) / 86400000);
  }

  get dueText(): string {
    const d = this.daysLeft;
    if (d === 0) return 'Due today';
    if (d > 0) return `Due in ${d} day${d === 1 ? '' : 's'}`;
    return `${-d} day${d === -1 ? '' : 's'} overdue`;
  }

  get hasDispatch(): boolean {
    return !!(this.letter?.dispatchedAt || this.letter?.dispatchMethod || this.letter?.dispatchReceivedBy);
  }

  // ── follow-up ───────────────────────────────────────────────────────────
  saveDue(): void {
    if (!this.dueInput) return;
    this.savingFollowUp = true;
    this.svc.setFollowUp(this.letter.id, this.dueInput).subscribe({
      next: (res: any) => this.done(res, 'Due date saved', () => (this.editingDue = false)),
      error: (e: any) => this.fail(e),
    });
  }

  removeDue(): void {
    this.savingFollowUp = true;
    this.svc.setFollowUp(this.letter.id, null).subscribe({
      next: (res: any) => this.done(res, 'Follow-up removed', () => (this.editingDue = false)),
      error: (e: any) => this.fail(e),
    });
  }

  saveAction(): void {
    if (!this.actionNote.trim()) return;
    this.savingFollowUp = true;
    this.svc.markActionTaken(this.letter.id, this.actionNote.trim()).subscribe({
      next: (res: any) => this.done(res, 'Action recorded — follow-up closed', () => { this.actionOpen = false; this.actionNote = ''; }),
      error: (e: any) => this.fail(e),
    });
  }

  reopen(): void {
    Swal.fire({ title: 'Reopen follow-up?', input: 'text', inputPlaceholder: 'Reason (optional)', showCancelButton: true, confirmButtonText: 'Reopen' }).then((r) => {
      if (!r.isConfirmed) return;
      this.savingFollowUp = true;
      this.svc.reopenFollowUp(this.letter.id, r.value || undefined).subscribe({
        next: (res: any) => this.done(res, 'Follow-up reopened'),
        error: (e: any) => this.fail(e),
      });
    });
  }

  // ── dispatch ────────────────────────────────────────────────────────────
  startDispatch(): void {
    if (!this.dispatch.dispatchedAt) this.dispatch.dispatchedAt = new Date().toISOString().slice(0, 10);
    this.editingDispatch = true;
  }

  saveDispatch(): void {
    this.savingDispatch = true;
    this.svc.recordDispatch(this.letter.id, this.dispatch).subscribe({
      next: (res: any) => {
        this.savingDispatch = false;
        this.editingDispatch = false;
        this.changed.emit(res.data?.letter);
        Swal.fire({ icon: 'success', title: 'Dispatch details saved', timer: 1400, showConfirmButton: false });
      },
      error: (e: any) => {
        this.savingDispatch = false;
        Swal.fire('Error', e?.error?.message || 'Failed to save.', 'error');
      },
    });
  }

  private done(res: any, msg: string, after?: () => void): void {
    this.savingFollowUp = false;
    after?.();
    this.changed.emit(res.data?.letter);
    Swal.fire({ icon: 'success', title: msg, timer: 1400, showConfirmButton: false });
  }

  private fail(e: any): void {
    this.savingFollowUp = false;
    Swal.fire('Error', e?.error?.message || 'Failed.', 'error');
  }
}
