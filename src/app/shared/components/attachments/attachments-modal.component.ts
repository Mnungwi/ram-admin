import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AttachmentEntity } from '../../../core/services/attachment.service';
import { AttachmentsComponent } from './attachments.component';

/**
 * Modal (side panel) ya attachments — inafunguliwa kutoka kitufe cha 📎 kwenye jedwali.
 *   <app-attachments-modal *ngIf="att" [entityType]="att.type" [entityId]="att.id"
 *       [heading]="att.heading" [canEdit]="..." (closed)="att = null" (countChange)="...">
 */
@Component({
  selector: 'app-attachments-modal',
  standalone: true,
  imports: [CommonModule, AttachmentsComponent],
  template: `
    <div class="am-overlay" (click)="closed.emit()"></div>
    <div class="am-panel">
      <div class="am-head">
        <div>
          <h6 class="mb-0"><i class="fa fa-paperclip me-2 text-primary"></i>Attachments</h6>
          <div class="small text-muted">{{ heading }}</div>
        </div>
        <button class="am-close" (click)="closed.emit()"><i class="fa fa-times"></i></button>
      </div>
      <div class="am-body">
        <app-attachments [entityType]="entityType" [entityId]="entityId" [canEdit]="canEdit"
          [title]="''" [hint]="hint" (countChange)="countChange.emit($event)"></app-attachments>
      </div>
    </div>
  `,
  styles: [
    `
      .am-overlay { position: fixed; inset: 0; background: rgba(17, 24, 39, 0.5); z-index: 1060; }
      .am-panel { position: fixed; top: 0; right: 0; bottom: 0; width: 680px; max-width: 96vw; background: #fff; z-index: 1061; display: flex; flex-direction: column; box-shadow: -8px 0 24px rgba(0, 0, 0, 0.15); }
      .am-head { display: flex; align-items: flex-start; justify-content: space-between; padding: 16px 20px; border-bottom: 1px solid #f3f4f6; }
      .am-body { padding: 16px 20px; overflow-y: auto; flex: 1; }
      .am-close { width: 30px; height: 30px; border-radius: 8px; border: none; background: #f3f4f6; color: #6b7280; cursor: pointer; }
    `,
  ],
})
export class AttachmentsModalComponent {
  @Input() entityType!: AttachmentEntity;
  @Input() entityId!: string;
  @Input() heading = '';
  @Input() hint = '';
  @Input() canEdit = false;
  @Output() closed = new EventEmitter<void>();
  @Output() countChange = new EventEmitter<number>();
}
