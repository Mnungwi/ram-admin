import { Component, EventEmitter, HostListener, Input, OnDestroy, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Observable } from 'rxjs';
import Swal from 'sweetalert2';
import { attachmentIcon, formatFileSize } from '../attachments/attachment-utils';

/** Faili moja la kuonyeshwa kwenye viewer */
export interface ViewerFile {
  /** Jina la faili (linatumika pia kwa download na kutambua aina) */
  name: string;
  /** URL ya API — inapakuliwa kupitia HttpClient (auth interceptor huongeza token) */
  url?: string;
  /** Au: chanzo cha Blob moja kwa moja (mf. PDF iliyotengenezwa kwenye browser) */
  load?: () => Observable<Blob>;
  blob?: Blob;
  mimeType?: string;
  size?: number;
  /** Taarifa za ziada zinazoonyeshwa kwenye paneli ya pembeni */
  meta?: { label: string; value: string }[];
}

type Kind = 'image' | 'pdf' | 'html' | 'text' | 'other';

/**
 * Viewer ya nyaraka (modern, full screen) — inatumika na DocumentViewerService.
 * PDF, picha, HTML na text zinaonyeshwa ndani ya ukurasa; nyingine zinaonyesha
 * kitufe cha download. Hakuna tab mpya.
 */
@Component({
  selector: 'app-document-viewer',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './document-viewer.component.html',
  styleUrls: ['./document-viewer.component.css'],
})
export class DocumentViewerComponent implements OnInit, OnDestroy {
  @Input() files: ViewerFile[] = [];
  @Input() index = 0;
  @Input() title = '';
  @Output() closed = new EventEmitter<void>();

  loading = false;
  error = '';
  kind: Kind = 'other';
  url: SafeResourceUrl | null = null;
  textContent = '';
  private blobUrl: string | null = null;
  private blobs = new Map<number, Blob>();

  zoom = 1;
  rotation = 0;
  showInfo = false;

  readonly size = formatFileSize;

  constructor(private http: HttpClient, private sanitizer: DomSanitizer) {}

  get current(): ViewerFile | undefined {
    return this.files[this.index];
  }

  iconOf(f?: ViewerFile): string {
    return attachmentIcon({ mimeType: f?.mimeType, fileName: f?.name });
  }

  ngOnInit(): void {
    document.body.style.overflow = 'hidden';
    this.open();
  }

  ngOnDestroy(): void {
    document.body.style.overflow = '';
    this.revoke();
  }

  private revoke(): void {
    if (this.blobUrl) URL.revokeObjectURL(this.blobUrl);
    this.blobUrl = null;
    this.url = null;
  }

  private kindOf(name: string, mime: string): Kind {
    const t = (mime || '').toLowerCase();
    const ext = (name || '').split('.').pop()?.toLowerCase() || '';
    if (t === 'application/pdf' || ext === 'pdf') return 'pdf';
    if ((t.startsWith('image/') && t !== 'image/heic' && !t.includes('dwg')) || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg'].includes(ext)) return 'image';
    if (t === 'text/html' || ['html', 'htm'].includes(ext)) return 'html';
    if (t.startsWith('text/') || ['txt', 'csv', 'json', 'log'].includes(ext)) return 'text';
    return 'other';
  }

  private fetchBlob(i: number): Observable<Blob> {
    const f = this.files[i];
    if (f.blob) return new Observable<Blob>((s) => (s.next(f.blob!), s.complete()));
    if (f.load) return f.load();
    return this.http.get(f.url!, { responseType: 'blob' });
  }

  open(): void {
    this.revoke();
    this.zoom = 1;
    this.rotation = 0;
    this.error = '';
    this.textContent = '';
    const f = this.current;
    if (!f) return;

    const cached = this.blobs.get(this.index);
    if (cached) return this.show(cached);

    this.loading = true;
    const i = this.index;
    this.fetchBlob(i).subscribe({
      next: (blob) => {
        this.blobs.set(i, blob);
        if (i === this.index) this.show(blob);
      },
      error: (err) => {
        this.loading = false;
        this.error =
          err?.status === 401 || err?.status === 403
            ? 'You do not have permission to open this file.'
            : err?.status === 404
              ? 'File not found on the server.'
              : 'Could not open this file.';
      },
    });
  }

  private show(blob: Blob): void {
    const f = this.current!;
    const mime = f.mimeType || blob.type || '';
    this.kind = this.kindOf(f.name, mime);
    if (!f.size) f.size = blob.size;
    if (!f.mimeType && blob.type) f.mimeType = blob.type;

    if (this.kind === 'text') {
      blob.text().then((t) => {
        this.textContent = t.length > 500000 ? t.slice(0, 500000) + '\n…' : t;
        this.loading = false;
      });
      return;
    }
    if (this.kind === 'other') {
      this.loading = false;
      return;
    }
    // Hakikisha aina sahihi ili PDF/picha zionyeshwe (si kupakuliwa)
    const typed = this.kind === 'pdf' ? 'application/pdf' : this.kind === 'html' ? 'text/html' : mime;
    this.blobUrl = URL.createObjectURL(typed && blob.type !== typed ? new Blob([blob], { type: typed }) : blob);
    this.url = this.sanitizer.bypassSecurityTrustResourceUrl(this.blobUrl);
    this.loading = false;
  }

  // ── Navigation ─────────────────────────────────────────────
  prev(): void {
    if (this.files.length < 2) return;
    this.index = (this.index - 1 + this.files.length) % this.files.length;
    this.open();
  }

  next(): void {
    if (this.files.length < 2) return;
    this.index = (this.index + 1) % this.files.length;
    this.open();
  }

  go(i: number): void {
    this.index = i;
    this.open();
  }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') this.closed.emit();
    else if (e.key === 'ArrowLeft') this.prev();
    else if (e.key === 'ArrowRight') this.next();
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
  rotate(): void {
    this.rotation = (this.rotation + 90) % 360;
  }
  resetView(): void {
    this.zoom = 1;
    this.rotation = 0;
  }

  // ── Actions ────────────────────────────────────────────────
  download(): void {
    const i = this.index;
    const f = this.current!;
    const save = (blob: Blob) => {
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = f.name || 'document';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    };
    const cached = this.blobs.get(i);
    if (cached) return save(cached);
    this.fetchBlob(i).subscribe({ next: save, error: () => Swal.fire('Error', 'Could not download the file.', 'error') });
  }

  print(): void {
    if (!this.blobUrl && this.kind !== 'text') return;
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    if (this.kind === 'image') {
      frame.srcdoc = `<html><body style="margin:0;display:flex;justify-content:center">
        <img src="${this.blobUrl}" style="max-width:100%;transform:rotate(${this.rotation}deg)" onload="setTimeout(()=>{window.focus();window.print();},100)">
        </body></html>`;
    } else if (this.kind === 'text') {
      const esc = this.textContent.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
      frame.srcdoc = `<html><body><pre style="white-space:pre-wrap;font:12px monospace">${esc}</pre><script>window.onload=()=>{window.focus();window.print();}<\/script></body></html>`;
    } else {
      frame.src = this.blobUrl!;
      frame.onload = () => setTimeout(() => frame.contentWindow?.print(), 300);
    }
    document.body.appendChild(frame);
    setTimeout(() => frame.remove(), 60000);
  }
}
