import { Component, EventEmitter, HostListener, Input, OnChanges, OnDestroy, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import Swal from 'sweetalert2';
import { AttachmentService } from '../../../core/services/attachment.service';
import { attachmentIcon, attachmentKind, formatFileSize } from './attachment-utils';

/**
 * Viewer ya attachments (full screen): ← → kwenda faili lililotangulia/lifuatalo,
 * zoom + rotate kwa picha, print, download, na paneli ya taarifa (kuhariri jina,
 * category na maelezo).
 */
@Component({
  selector: 'app-attachment-viewer',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './attachment-viewer.component.html',
  styleUrls: ['./attachment-viewer.component.css'],
})
export class AttachmentViewerComponent implements OnChanges, OnDestroy {
  @Input() items: any[] = [];
  @Input() index = 0;
  @Input() canEdit = false;
  @Input() categories: string[] = [];
  @Output() closed = new EventEmitter<void>();
  @Output() updated = new EventEmitter<any>();
  @Output() deleted = new EventEmitter<any>();

  loading = false;
  error = '';
  url: SafeResourceUrl | null = null;
  private blobUrl: string | null = null;

  zoom = 1;
  rotation = 0;
  showInfo = true;

  // Kuhariri taarifa
  editing = false;
  saving = false;
  edit = { fileName: '', category: '', description: '' };

  readonly icon = attachmentIcon;
  readonly size = formatFileSize;

  constructor(private svc: AttachmentService, private sanitizer: DomSanitizer) {}

  get current(): any {
    return this.items[this.index];
  }

  get kind(): 'image' | 'pdf' | 'other' {
    return attachmentKind(this.current);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['index'] || changes['items']) this.open();
  }

  ngOnDestroy(): void {
    this.revoke();
  }

  private revoke(): void {
    if (this.blobUrl) URL.revokeObjectURL(this.blobUrl);
    this.blobUrl = null;
    this.url = null;
  }

  open(): void {
    this.revoke();
    this.zoom = 1;
    this.rotation = 0;
    this.editing = false;
    this.error = '';
    const a = this.current;
    if (!a || this.kind === 'other') return;
    this.loading = true;
    this.svc.fileBlob(a.id, true).subscribe({
      next: (blob) => {
        this.blobUrl = URL.createObjectURL(new Blob([blob], { type: a.mimeType || blob.type }));
        this.url = this.sanitizer.bypassSecurityTrustResourceUrl(this.blobUrl);
        this.loading = false;
      },
      error: () => {
        this.loading = false;
        this.error = 'Could not open this file.';
      },
    });
  }

  // ── Navigation ─────────────────────────────────────────────
  prev(): void {
    if (this.items.length < 2) return;
    this.index = (this.index - 1 + this.items.length) % this.items.length;
    this.open();
  }

  next(): void {
    if (this.items.length < 2) return;
    this.index = (this.index + 1) % this.items.length;
    this.open();
  }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (this.editing) return; // usiingilie kuandika kwenye fomu
    if (e.key === 'ArrowLeft') this.prev();
    else if (e.key === 'ArrowRight') this.next();
    else if (e.key === 'Escape') this.closed.emit();
    else if (this.kind === 'image' && (e.key === '+' || e.key === '=')) this.zoomIn();
    else if (this.kind === 'image' && e.key === '-') this.zoomOut();
  }

  // ── Image tools ────────────────────────────────────────────
  zoomIn(): void {
    this.zoom = Math.min(5, +(this.zoom + 0.25).toFixed(2));
  }
  zoomOut(): void {
    this.zoom = Math.max(0.25, +(this.zoom - 0.25).toFixed(2));
  }
  resetView(): void {
    this.zoom = 1;
    this.rotation = 0;
  }
  rotate(): void {
    this.rotation = (this.rotation + 90) % 360;
  }

  // ── Actions ────────────────────────────────────────────────
  download(): void {
    const a = this.current;
    if (!a) return;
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

  print(): void {
    if (!this.blobUrl) return;
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    if (this.kind === 'image') {
      frame.srcdoc = `<html><body style="margin:0;display:flex;justify-content:center">
        <img src="${this.blobUrl}" style="max-width:100%;transform:rotate(${this.rotation}deg)" onload="setTimeout(()=>{window.focus();window.print();},100)">
        </body></html>`;
    } else {
      frame.src = this.blobUrl;
      frame.onload = () => setTimeout(() => frame.contentWindow?.print(), 300);
    }
    document.body.appendChild(frame);
    setTimeout(() => frame.remove(), 60000);
  }

  startEdit(): void {
    const a = this.current;
    const ext = (a.fileName.match(/\.[^.]+$/) || [''])[0];
    this.edit = {
      fileName: ext ? a.fileName.slice(0, -ext.length) : a.fileName,
      category: a.category || '',
      description: a.description || '',
    };
    this.editing = true;
  }

  saveEdit(): void {
    const a = this.current;
    if (!this.edit.fileName.trim()) return;
    this.saving = true;
    this.svc
      .update(a.id, {
        fileName: this.edit.fileName.trim(),
        category: this.edit.category || null,
        description: this.edit.description.trim() || null,
      })
      .subscribe({
        next: (res: any) => {
          this.saving = false;
          this.editing = false;
          const updated = res?.data?.attachment || { ...a, ...this.edit };
          this.items[this.index] = updated;
          this.updated.emit(updated);
        },
        error: (err: any) => {
          this.saving = false;
          Swal.fire('Error', err?.error?.message || 'Failed to save.', 'error');
        },
      });
  }

  remove(): void {
    const a = this.current;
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
        next: () => {
          this.deleted.emit(a);
          this.items = this.items.filter((x) => x.id !== a.id);
          if (!this.items.length) return this.closed.emit();
          this.index = Math.min(this.index, this.items.length - 1);
          this.open();
        },
        error: (err: any) => Swal.fire('Error', err?.error?.message || 'Failed to delete.', 'error'),
      });
    });
  }
}
