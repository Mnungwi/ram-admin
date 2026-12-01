import { booleanAttribute, Component, ElementRef, EventEmitter, Input, OnDestroy, Output, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';

/**
 * The app's one file picker — drag & drop or click, same look as the
 * Attachments panel. Use it instead of a bare <input type="file">.
 *
 *   <app-file-drop accept=".pdf,image/*" (filesChange)="file = $event[0]"></app-file-drop>
 *
 * Existing `(change)` handlers that read `event.target.files` can be bound
 * unchanged with `(picked)="onFileSelected($event)"`.
 *
 *  - keepList (default true): selected files stay listed (form fields).
 *    Set false for "pick → upload straight away" places; the parent shows
 *    the result itself.
 */
@Component({
  selector: 'app-file-drop',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './file-drop.component.html',
  styleUrls: ['./file-drop.component.css'],
})
export class FileDropComponent implements OnDestroy {
  @Input({ transform: booleanAttribute }) multiple = false;
  /** same syntax as <input accept>, e.g. ".pdf,.docx,image/*" */
  @Input() accept = '';
  @Input() maxSizeMb = 20;
  @Input() hint = '';
  @Input() label = '';
  @Input({ transform: booleanAttribute }) disabled = false;
  @Input({ transform: booleanAttribute }) busy = false;
  @Input({ transform: booleanAttribute }) compact = false;
  @Input({ transform: booleanAttribute }) keepList = true;

  /** the current selection (whole list) */
  @Output() filesChange = new EventEmitter<File[]>();
  /** `{ target: { files } }` — drop-in for handlers written for (change) on an <input type="file"> */
  @Output() picked = new EventEmitter<any>();

  @ViewChild('input') input?: ElementRef<HTMLInputElement>;

  files: File[] = [];
  previews = new Map<File, string>();
  over = false;
  error = '';

  get acceptText(): string {
    if (!this.accept) return 'Any file';
    const map: Record<string, string> = {
      'image/*': 'images', '.pdf': 'PDF', '.doc': 'Word', '.docx': 'Word', '.xls': 'Excel', '.xlsx': 'Excel',
      '.csv': 'CSV', '.zip': 'ZIP', '.dwg': 'DWG', '.dxf': 'DXF', '.jpg': 'JPG', '.jpeg': 'JPG', '.png': 'PNG',
      '.webp': 'WebP', '.bmp': 'BMP', '.ppt': 'PowerPoint', '.pptx': 'PowerPoint', '.txt': 'Text',
    };
    const parts = this.accept.split(',').map((a) => a.trim().toLowerCase())
      .map((a) => map[a] || (a.startsWith('image/') ? a.slice(6).toUpperCase() : a.startsWith('application/') ? '' : a.replace('.', '').toUpperCase()))
      .filter(Boolean);
    return [...new Set(parts)].join(', ');
  }

  open(): void {
    if (this.disabled || this.busy) return;
    this.input?.nativeElement.click();
  }

  onInput(e: Event): void {
    const list = Array.from((e.target as HTMLInputElement).files || []);
    (e.target as HTMLInputElement).value = '';
    this.add(list);
  }

  onDragOver(e: DragEvent): void {
    e.preventDefault();
    if (!this.disabled && !this.busy) this.over = true;
  }

  onDrop(e: DragEvent): void {
    e.preventDefault();
    this.over = false;
    if (this.disabled || this.busy) return;
    this.add(Array.from(e.dataTransfer?.files || []));
  }

  remove(f: File, e?: Event): void {
    e?.stopPropagation();
    this.files = this.files.filter((x) => x !== f);
    this.revoke(f);
    this.emit();
  }

  /** clear from the parent (e.g. after a successful upload) */
  clear(): void {
    this.files.forEach((f) => this.revoke(f));
    this.files = [];
    this.error = '';
  }

  private add(list: File[]): void {
    this.error = '';
    if (!list.length) return;
    const ok: File[] = [];
    for (const f of list) {
      if (!this.matches(f)) {
        this.error = `"${f.name}" is not an allowed file type (${this.acceptText}).`;
        continue;
      }
      if (f.size > this.maxSizeMb * 1024 * 1024) {
        this.error = `"${f.name}" is larger than ${this.maxSizeMb} MB.`;
        continue;
      }
      ok.push(f);
    }
    if (!ok.length) return;
    if (!this.multiple) {
      this.clear();
      this.files = [ok[0]];
    } else {
      this.files = [...this.files, ...ok];
    }
    for (const f of this.files) {
      if (f.type.startsWith('image/') && !this.previews.has(f)) this.previews.set(f, URL.createObjectURL(f));
    }
    const emitted = this.multiple ? ok : [ok[0]];
    this.emit(emitted);
    if (!this.keepList) this.clear();
  }

  private emit(newOnes?: File[]): void {
    const list = this.keepList ? this.files : newOnes || [];
    this.filesChange.emit(list);
    this.picked.emit({ target: { files: list, value: '' } });
  }

  private matches(f: File): boolean {
    if (!this.accept) return true;
    const name = f.name.toLowerCase();
    const type = (f.type || '').toLowerCase();
    return this.accept.split(',').map((a) => a.trim().toLowerCase()).some((a) =>
      a.startsWith('.') ? name.endsWith(a) : a.endsWith('/*') ? type.startsWith(a.slice(0, -1)) : type === a,
    );
  }

  private revoke(f: File): void {
    const u = this.previews.get(f);
    if (u) URL.revokeObjectURL(u);
    this.previews.delete(f);
  }

  icon(f: File): string {
    const n = f.name.toLowerCase();
    if (f.type.startsWith('image/')) return 'fa-file-image';
    if (n.endsWith('.pdf')) return 'fa-file-pdf';
    if (/\.(docx?|odt|rtf)$/.test(n)) return 'fa-file-word';
    if (/\.(xlsx?|csv|ods)$/.test(n)) return 'fa-file-excel';
    if (/\.(pptx?)$/.test(n)) return 'fa-file-powerpoint';
    if (/\.(zip|rar|7z)$/.test(n)) return 'fa-file-zipper';
    return 'fa-file';
  }

  size(b: number): string {
    if (b >= 1048576) return (b / 1048576).toFixed(1) + ' MB';
    return Math.max(1, Math.round(b / 1024)) + ' KB';
  }

  ngOnDestroy(): void {
    this.clear();
  }
}
