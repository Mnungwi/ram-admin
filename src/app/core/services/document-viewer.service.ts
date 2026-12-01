import { ApplicationRef, ComponentRef, EnvironmentInjector, Injectable, createComponent } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import Swal from 'sweetalert2';
import { DocumentViewerComponent, ViewerFile } from '../../shared/components/document-viewer/document-viewer.component';

export type { ViewerFile } from '../../shared/components/document-viewer/document-viewer.component';

/**
 * Viewer moja ya nyaraka kwa mfumo mzima — badala ya kufungua tab mpya.
 *
 *   this.viewer.open([{ name: doc.fileName, url: this.docSvc.getPreviewUrl(...) }]);
 *   this.viewer.open(files, startIndex, 'Letter attachments');
 *   this.viewer.download(url, 'file.pdf');   // pakua bila kufungua tab
 */
@Injectable({ providedIn: 'root' })
export class DocumentViewerService {
  private ref: ComponentRef<DocumentViewerComponent> | null = null;

  constructor(private appRef: ApplicationRef, private injector: EnvironmentInjector, private http: HttpClient) {}

  open(files: ViewerFile | ViewerFile[], index = 0, title = ''): void {
    const list = (Array.isArray(files) ? files : [files]).filter((f) => f && (f.url || f.load || f.blob));
    if (!list.length) return;
    this.close();

    const ref = createComponent(DocumentViewerComponent, { environmentInjector: this.injector });
    ref.instance.files = list;
    ref.instance.index = Math.min(Math.max(0, index), list.length - 1);
    ref.instance.title = title;
    ref.instance.closed.subscribe(() => this.close());
    this.appRef.attachView(ref.hostView);
    document.body.appendChild(ref.location.nativeElement);
    // Endesha change detection mara moja — viewer ionekane hata ikiitwa nje ya Angular zone
    ref.changeDetectorRef.detectChanges();
    this.ref = ref;
  }

  /** Fungua Blob iliyotengenezwa kwenye browser (mf. ripoti ya jsPDF) */
  openBlob(blob: Blob, name: string, title = ''): void {
    this.open({ name, blob, mimeType: blob.type || undefined, size: blob.size }, 0, title);
  }

  close(): void {
    if (!this.ref) return;
    this.appRef.detachView(this.ref.hostView);
    this.ref.destroy();
    this.ref = null;
  }

  /** Pakua faili kupitia HttpClient (auth interceptor) — bila kufungua tab mpya */
  download(url: string, name: string): void {
    this.http.get(url, { responseType: 'blob' }).subscribe({
      next: (blob) => {
        const href = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = href;
        a.download = name || 'document';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(href), 1000);
      },
      error: (err) =>
        Swal.fire('Error', err?.status === 403 ? 'You do not have permission to download this file.' : 'Could not download the file.', 'error'),
    });
  }
}
