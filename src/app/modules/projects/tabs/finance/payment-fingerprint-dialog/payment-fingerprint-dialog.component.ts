import { FileDropComponent } from '../../../../../shared/components/file-drop/file-drop.component';
import { Component, EventEmitter, Input, OnInit, Output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FinanceService } from '../../../../../core/services/domain.services';
import { AuthService } from '../../../../../core/services/auth.service';
import { FingerprintScannerService, ScanResult } from '../../../../../core/services/fingerprint-scanner.service';
import Swal from 'sweetalert2';

export type FingerprintMode = 'pay' | 'verify';

const DIGITS = ['thumb', 'index', 'middle', 'ring', 'little'];

/**
 * 'pay'    – recipient places the chosen finger on the USB scanner; saving it
 *            marks the payment Paid.
 * 'verify' – recipient disputes the payment: scan the SAME finger again. The
 *            backend's matcher compares it with the payment-time capture
 *            (camera photo or scanner, any mix) and returns MATCH / NO MATCH.
 *            Only if the matcher is unavailable does the reviewer decide
 *            from the two images side by side.
 * If no scanner service is reachable, an image file can be uploaded instead.
 */
@Component({
  selector: 'app-payment-fingerprint-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, FileDropComponent],
  templateUrl: './payment-fingerprint-dialog.component.html',
  styleUrls: ['./payment-fingerprint-dialog.component.css'],
})
export class PaymentFingerprintDialogComponent implements OnInit {
  @Input() projectId!: string;
  @Input() payment: any;
  @Input() mode: FingerprintMode = 'pay';
  @Output() closed = new EventEmitter<void>();
  @Output() done = new EventEmitter<void>();

  readonly hands = [
    { hand: 'right', label: 'Right hand' },
    { hand: 'left', label: 'Left hand' },
  ];
  readonly digits = DIGITS;

  finger = signal<string | null>(null);
  scan = signal<ScanResult | null>(null);
  uploadedFile = signal<File | null>(null);
  previewUrl = signal<string | null>(null);
  scanning = signal(false);
  submitting = signal(false);
  scannerError = signal<string | null>(null);

  // verify mode
  loadingRecord = signal(false);
  record = signal<any>(null);
  result = signal<any>(null); // saved verification record

  constructor(
    private financeSvc: FinanceService,
    private scanner: FingerprintScannerService,
    private auth: AuthService,
  ) {}

  ngOnInit(): void {
    if (this.mode === 'verify') this.loadRecord();
  }

  get recipient(): string {
    return this.payment?.paidTo?.name || 'the recipient';
  }

  fingerLabel(f?: string | null): string {
    return f ? f.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '—';
  }

  imageUrl(fingerprintId: string): string {
    return this.financeSvc.paymentFingerprintImageUrl(this.projectId, this.payment.id, fingerprintId, this.auth.getAccessToken());
  }

  loadRecord(): void {
    this.loadingRecord.set(true);
    this.financeSvc.getPaymentFingerprints(this.projectId, this.payment.id).subscribe({
      next: (res: any) => {
        this.record.set(res.data);
        this.finger.set(res.data?.requiredFinger || null);
        this.loadingRecord.set(false);
      },
      error: (err: any) => {
        this.loadingRecord.set(false);
        Swal.fire('Error', err?.error?.message || 'Could not load the payment fingerprint.', 'error');
      },
    });
  }

  async scanFinger(): Promise<void> {
    this.scannerError.set(null);
    this.scanning.set(true);
    try {
      const result = await this.scanner.capture();
      this.scan.set(result);
      this.uploadedFile.set(null);
      this.previewUrl.set(`data:image/bmp;base64,${result.imageBase64}`);
    } catch (e: any) {
      this.scannerError.set(e?.message || 'Scan failed.');
    } finally {
      this.scanning.set(false);
    }
  }

  onFileSelected(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.scan.set(null);
    this.uploadedFile.set(file);
    this.previewUrl.set(URL.createObjectURL(file));
  }

  get hasCapture(): boolean {
    return !!this.scan() || !!this.uploadedFile();
  }

  private buildForm(): FormData {
    const form = new FormData();
    const scan = this.scan();
    if (scan) {
      form.append('image', this.scanner.toBlob(scan.imageBase64), 'fingerprint.bmp');
      form.append('source', 'usb_scanner');
      form.append('template', scan.templateBase64);
      form.append('quality', String(scan.quality));
    } else {
      const file = this.uploadedFile()!;
      form.append('image', file, file.name);
      // An uploaded image has no template → treated like a camera capture
      form.append('source', 'camera');
    }
    form.append('finger', this.finger()!);
    return form;
  }

  confirmPayment(): void {
    if (!this.finger() || !this.hasCapture) return;
    this.submitting.set(true);
    this.financeSvc.capturePaymentFingerprint(this.projectId, this.payment.id, this.buildForm()).subscribe({
      next: () => {
        this.submitting.set(false);
        Swal.fire({ icon: 'success', title: 'Payment confirmed', text: `Fingerprint (${this.fingerLabel(this.finger())}) saved.`, timer: 2000, showConfirmButton: false });
        this.done.emit();
        this.closed.emit();
      },
      error: (err: any) => {
        this.submitting.set(false);
        this.showCaptureError(err, 'Failed to save fingerprint.');
      },
    });
  }

  // The backend's fingerprint matcher compares the new capture with the one
  // taken at payment and returns MATCH / NO MATCH with a score.
  compare(): void {
    if (!this.finger() || !this.hasCapture) return;
    this.submitting.set(true);
    this.financeSvc.verifyPaymentFingerprint(this.projectId, this.payment.id, this.buildForm()).subscribe({
      next: (res: any) => {
        this.submitting.set(false);
        this.result.set(res.data?.fingerprint);
        // matched === null → matcher unavailable; message explains, reviewer decides
        if (res.data?.fingerprint?.matched === null) this.scannerError.set(res.message);
        this.done.emit();
      },
      error: (err: any) => {
        this.submitting.set(false);
        this.showCaptureError(err, 'Failed to save verification.');
      },
    });
  }

  // 422 = capture unusable (blurred photo, finger too small) → clear it for a retake
  private showCaptureError(err: any, fallback: string): void {
    if (err?.status === 422) {
      this.scan.set(null);
      this.uploadedFile.set(null);
      this.previewUrl.set(null);
      Swal.fire('Retake fingerprint', err.error?.message, 'warning');
    } else {
      Swal.fire('Error', err?.error?.message || fallback, 'error');
    }
  }

  decide(matched: boolean): void {
    const fp = this.result();
    if (!fp) return;
    this.submitting.set(true);
    this.financeSvc.decidePaymentFingerprint(this.projectId, this.payment.id, fp.id, matched).subscribe({
      next: () => {
        this.submitting.set(false);
        Swal.fire({ icon: 'success', title: matched ? 'Recorded as a match' : 'Recorded as NOT a match', timer: 1800, showConfirmButton: false });
        this.done.emit();
        this.closed.emit();
      },
      error: (err: any) => {
        this.submitting.set(false);
        Swal.fire('Error', err?.error?.message || 'Failed to record decision.', 'error');
      },
    });
  }
}
