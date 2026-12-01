import { Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';

/**
 * Talks to the USB fingerprint scanner through SecuGen's WebAPI — a small
 * local service (installed on the PC with the scanner's driver) that listens
 * on https://localhost:8443. Browsers can't reach USB scanners directly, so
 * this local service is the bridge.
 *
 * Plain fetch() (not HttpClient) on purpose: the app's HTTP interceptor
 * attaches our API's Bearer token to every HttpClient request, and that must
 * never be sent to a third-party local service.
 */
export interface ScanResult {
  imageBase64: string; // BMP
  templateBase64: string; // ISO 19794-2 template (stored for future use)
  quality: number;
}

// SecuGen WebAPI error codes worth explaining to the user
const SCANNER_ERRORS: Record<number, string> = {
  51: 'Scanner driver/service error — reconnect the scanner and try again.',
  52: 'Scanner service is not running correctly.',
  54: 'Timed out waiting for a finger. Place the finger on the scanner and try again.',
  55: 'No fingerprint scanner found. Check the USB connection.',
  56: 'Scanner service could not start.',
  57: 'Wrong image size from scanner.',
  58: 'Scanner is busy — close other apps using it.',
  10004: 'Scanner service license error.',
};

@Injectable({ providedIn: 'root' })
export class FingerprintScannerService {
  private readonly base = environment.fingerprintScannerUrl;

  /** Minimum image quality (0–100) accepted from the scanner. */
  readonly minQuality = 50;

  private async post(path: string, params: Record<string, string>): Promise<any> {
    let res: Response;
    try {
      res = await fetch(`${this.base}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(params).toString(),
      });
    } catch {
      throw new Error(
        `Cannot reach the fingerprint scanner service at ${this.base}. ` +
          'Make sure the SecuGen WebAPI is installed and running on this PC, and open ' +
          `${this.base} once in the browser to accept its certificate.`,
      );
    }
    const data = await res.json();
    if (data.ErrorCode !== 0) {
      throw new Error(SCANNER_ERRORS[data.ErrorCode] || `Scanner error code ${data.ErrorCode}`);
    }
    return data;
  }

  /** Waits (up to `timeoutMs`) for a finger on the scanner and captures it. */
  async capture(timeoutMs = 15000): Promise<ScanResult> {
    const data = await this.post('/SGIFPCapture', {
      Timeout: String(timeoutMs),
      Quality: String(this.minQuality),
      licstr: '',
      templateFormat: 'ISO',
    });
    return {
      imageBase64: data.BMPBase64,
      templateBase64: data.TemplateBase64,
      quality: Number(data.ImageQuality) || 0,
    };
  }

  /** BMP base64 from the scanner → Blob ready for multipart upload. */
  toBlob(imageBase64: string): Blob {
    const bytes = Uint8Array.from(atob(imageBase64), (c) => c.charCodeAt(0));
    return new Blob([bytes], { type: 'image/bmp' });
  }
}
