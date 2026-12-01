import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { ApiService } from './api.service';

/** Aina za rekodi zinazokubali attachments (lazima zilingane na backend ENTITIES) */
export type AttachmentEntity =
  | 'ipc'
  | 'ipc_receipt'
  | 'invoice'
  | 'invoice_payment'
  | 'expense'
  | 'payment'
  | 'lpo'
  | 'requisition'
  | 'site_fund'
  | 'event'
  | 'other_payment'
  | 'event_log'
  | 'letter_dispatch';

@Injectable({ providedIn: 'root' })
export class AttachmentService extends ApiService {
  constructor(http: HttpClient) {
    super(http);
  }

  list(entityType: AttachmentEntity, entityId: string) {
    return this.get<any>('/attachments', { entityType, entityId });
  }

  /** Idadi ya attachments kwa kila rekodi: { [entityId]: n } */
  counts(entityType: AttachmentEntity, projectId: string, ids: string[]): Observable<Record<string, number>> {
    if (!ids.length) return of({});
    return this.get<any>('/attachments/counts', { entityType, projectId, ids: ids.join(',') }).pipe(
      map((res: any) => res?.data?.counts || {}),
      catchError(() => of({})),
    );
  }

  uploadFiles(entityType: AttachmentEntity, entityId: string, files: File[], description?: string, category?: string) {
    const fd = new FormData();
    fd.append('entityType', entityType);
    fd.append('entityId', entityId);
    if (description) fd.append('description', description);
    if (category) fd.append('category', category);
    files.forEach((f) => fd.append('files', f, f.name));
    return this.upload<any>('/attachments', fd);
  }

  /** Faili kama Blob (inapita kwenye auth interceptor — hakuna token kwenye URL) */
  fileBlob(id: string, inline = true) {
    return this.getBlob(`/attachments/${id}/download${inline ? '?inline=true' : ''}`);
  }

  /** Badilisha jina linaloonyeshwa, category au maelezo */
  update(id: string, data: { fileName?: string; description?: string | null; category?: string | null }) {
    return this.patch<any>(`/attachments/${id}`, data);
  }

  delete(id: string) {
    return this.remove<any>(`/attachments/${id}`);
  }
}

/** Aina za nyaraka (categories) kwa kila sehemu — zinaonyeshwa kama chaguo wakati wa kupakia */
export const ATTACHMENT_CATEGORIES: Record<AttachmentEntity, string[]> = {
  ipc: ['Signed IPC', 'Valuation', 'Measurement sheet', 'Site photos', 'Correspondence', 'Other'],
  ipc_receipt: ['Bank slip', 'Remittance advice', 'Cheque copy', 'Other'],
  invoice: ['Invoice copy', 'Delivery note', 'GRN', 'Quotation', 'Other'],
  invoice_payment: ['Bank slip', 'Remittance advice', 'Cheque copy', 'Other'],
  expense: ['Receipt', 'EFD receipt', 'Supporting document', 'Other'],
  payment: ['Payment voucher', 'Measurement sheet', 'Signed acknowledgement', 'Photo of work', 'Other'],
  lpo: ['Quotation', 'Signed LPO', 'Delivery note', 'GRN', 'Other'],
  requisition: ['Drawing', 'Specification', 'Quotation', 'Signed requisition', 'Other'],
  site_fund: ['Signed handover', 'Bank slip', 'Mobile money slip', 'Other'],
  other_payment: ['Receipt', 'Payment voucher', 'Bank slip', 'Official invoice / demand note', 'Contract / agreement', 'Other'],
  event: ['Agenda', 'Minutes', 'Drawing', 'Photo', 'Report', 'Other'],
  event_log: ['Evidence / photo', 'Report', 'Minutes', 'Signed document', 'Other'],
  letter_dispatch: ['Signed / stamped copy', 'Acknowledgement of receipt', 'Courier / postal slip', 'Email proof', 'Other'],
};
