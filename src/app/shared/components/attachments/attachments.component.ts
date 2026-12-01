import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import Swal from 'sweetalert2';
import { ATTACHMENT_CATEGORIES, AttachmentEntity, AttachmentService } from '../../../core/services/attachment.service';
import { AttachmentViewerComponent } from './attachment-viewer.component';
import { attachmentIcon, attachmentKind, formatFileSize } from './attachment-utils';

const VIEW_KEY = 'ram.attachments.view';

/**
 * Attachment manager: kupakia (drag & drop, category, maelezo), grid/list view yenye
 * thumbnails, kutafuta, kuchuja kwa category, muhtasari, download all, na viewer
 * (preview yenye ← →, zoom, rotate, print, kuhariri taarifa).
 *
 *   <app-attachments entityType="invoice" [entityId]="inv.id" [canEdit]="true"></app-attachments>
 */
@Component({
  selector: 'app-attachments',
  standalone: true,
  imports: [CommonModule, FormsModule, AttachmentViewerComponent],
  templateUrl: './attachments.component.html',
  styleUrls: ['./attachments.component.css'],
})
export class AttachmentsComponent implements OnChanges, OnDestroy {
  @Input() entityType!: AttachmentEntity;
  @Input() entityId!: string;
  @Input() canEdit = false;
  @Input() title = 'Attachments';
  @Input() hint = '';
  @Output() countChange = new EventEmitter<number>();

  items: any[] = [];
  loading = false;

  // Kupakia
  showUpload = false;
  pending: File[] = [];
  uploadCategory = '';
  uploadDescription = '';
  uploading = false;
  dragOver = false;

  // Kuonyesha
  view: 'grid' | 'list' = 'grid';
  search = '';
  categoryFilter = '';
  thumbs: Record<string, SafeUrl> = {};
  private thumbUrls: string[] = [];

  // Viewer
  viewerIndex: number | null = null;
  viewerItems: any[] = [];

  readonly icon = attachmentIcon;
  readonly kind = attachmentKind;
  readonly size = formatFileSize;

  constructor(private svc: AttachmentService, private sanitizer: DomSanitizer) {
    try {
      const v = localStorage.getItem(VIEW_KEY);
      if (v === 'grid' || v === 'list') this.view = v;
    } catch {
      /* hifadhi ya browser haipatikani — tumia default */
    }
  }

  get categories(): string[] {
    return ATTACHMENT_CATEGORIES[this.entityType] || ['Other'];
  }

  ngOnChanges(changes: SimpleChanges): void {
    if ((changes['entityId'] || changes['entityType']) && this.entityId && this.entityType) {
      this.uploadCategory = this.categories[0] || '';
      this.load();
    }
  }

  ngOnDestroy(): void {
    this.thumbUrls.forEach((u) => URL.revokeObjectURL(u));
  }

  load(): void {
    this.loading = true;
    this.svc.list(this.entityType, this.entityId).subscribe({
      next: (res: any) => {
        this.items = res?.data?.attachments || [];
        this.countChange.emit(this.items.length);
        this.loading = false;
        this.loadThumbs();
      },
      error: () => (this.loading = false),
    });
  }

  /** Thumbnails halisi kwa picha (nyingine zinaonyesha icon) */
  private loadThumbs(): void {
    for (const a of this.items) {
      if (this.kind(a) !== 'image' || this.thumbs[a.id] || (a.fileSize || 0) > 8 * 1024 * 1024) continue;
      this.svc.fileBlob(a.id, true).subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          this.thumbUrls.push(url);
          this.thumbs = { ...this.thumbs, [a.id]: this.sanitizer.bypassSecurityTrustUrl(url) };
        },
        error: () => {},
      });
    }
  }

  // ── Muhtasari / filters ───────────────────────────────────
  get filtered(): any[] {
    const t = this.search.trim().toLowerCase();
    return this.items.filter((a) => {
      if (this.categoryFilter && (a.category || 'Uncategorised') !== this.categoryFilter) return false;
      if (!t) return true;
      return `${a.fileName} ${a.description || ''} ${a.category || ''}`.toLowerCase().includes(t);
    });
  }

  get categoryCounts(): { name: string; n: number }[] {
    const m = new Map<string, number>();
    for (const a of this.items) {
      const k = a.category || 'Uncategorised';
      m.set(k, (m.get(k) || 0) + 1);
    }
    return [...m.entries()].map(([name, n]) => ({ name, n }));
  }

  get totalSize(): number {
    return this.items.reduce((s, a) => s + (a.fileSize || 0), 0);
  }

  setView(v: 'grid' | 'list'): void {
    this.view = v;
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* ignore */
    }
  }

  // ── Kupakia ────────────────────────────────────────────────
  onPick(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    this.addFiles(Array.from(input.files || []));
    input.value = '';
  }

  onDragOver(ev: DragEvent): void {
    ev.preventDefault();
    this.dragOver = true;
    if (this.canEdit) this.showUpload = true;
  }

  onDrop(ev: DragEvent): void {
    ev.preventDefault();
    this.dragOver = false;
    if (!this.canEdit) return;
    this.addFiles(Array.from(ev.dataTransfer?.files || []));
  }

  private addFiles(files: File[]): void {
    const tooBig = files.filter((f) => f.size > 20 * 1024 * 1024);
    if (tooBig.length) Swal.fire('File too large', `${tooBig.map((f) => f.name).join(', ')} — max 20MB each.`, 'warning');
    this.pending = [...this.pending, ...files.filter((f) => f.size <= 20 * 1024 * 1024)].slice(0, 10);
    if (this.pending.length) this.showUpload = true;
  }

  cancelUpload(): void {
    this.pending = [];
    this.uploadDescription = '';
    this.showUpload = false;
  }

  uploadPending(): void {
    if (!this.pending.length) return;
    this.uploading = true;
    this.svc
      .uploadFiles(this.entityType, this.entityId, this.pending, this.uploadDescription.trim() || undefined, this.uploadCategory || undefined)
      .subscribe({
        next: () => {
          this.uploading = false;
          this.cancelUpload();
          this.load();
        },
        error: (err: any) => {
          this.uploading = false;
          Swal.fire('Upload failed', err?.error?.message || 'Could not upload the file(s).', 'error');
        },
      });
  }

  // ── Viewer / actions ───────────────────────────────────────
  openViewer(a: any): void {
    this.viewerItems = [...this.filtered];
    this.viewerIndex = Math.max(0, this.viewerItems.findIndex((x) => x.id === a.id));
  }

  closeViewer(): void {
    this.viewerIndex = null;
  }

  onViewerUpdated(updated: any): void {
    this.items = this.items.map((a) => (a.id === updated.id ? updated : a));
  }

  onViewerDeleted(a: any): void {
    this.items = this.items.filter((x) => x.id !== a.id);
    this.countChange.emit(this.items.length);
  }

  download(a: any): void {
    this.svc.fileBlob(a.id, false).subscribe({
      next: (blob) => {
        const href = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = href;
        link.download = a.fileName;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(href), 1000);
      },
      error: () => Swal.fire('Error', 'Could not download the file.', 'error'),
    });
  }

  /** Download zote (zilizochujwa) moja baada ya nyingine */
  async downloadAll(): Promise<void> {
    const list = this.filtered;
    for (let i = 0; i < list.length; i++) {
      this.download(list[i]);
      await new Promise((r) => setTimeout(r, 400));
    }
  }

  remove(a: any): void {
    Swal.fire({
      title: 'Delete attachment?',
      text: a.fileName,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      confirmButtonText: 'Yes, delete',
    }).then((r) => {
      if (!r.isConfirmed) return;
      this.svc.delete(a.id).subscribe({
        next: () => this.load(),
        error: (err: any) => Swal.fire('Error', err?.error?.message || 'Failed to delete.', 'error'),
      });
    });
  }
}
