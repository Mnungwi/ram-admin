import jsPDF from 'jspdf';
import { environment } from '../../../environments/environment';

// Shared "official report" letterhead for every printable PDF in the app —
// company logo (transparent, no background) + name/contact block + an
// accent rule + footer.
//
// EVERYTHING comes from the database (Website settings / Letter Template
// page — the same values used on official letters):
//   site_title           → company name
//   site_logo            → logo            (fallback: Appearance logo, then assets/img/logo.png)
//   contact_address / contact_phone / contact_email
//   letter_website_url   → website         (fallback: site_url)
//   letter_tin_number / letter_vat_number
//   letter_accent_color  → header bar + table accent
//   letter_footer_text   → footer line
// Values are cached briefly and refreshed, so a change in Settings shows up
// in the next report without reloading the app (see invalidateCompanyBranding).

type RGB = [number, number, number];

export interface CompanyBranding {
  name: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  tin: string;
  vat: string;
  footerText: string;
  logoUrl: string;
  /** letter_accent_color as RGB */
  accent: RGB;
}

const DEFAULT_ACCENT: RGB = [30, 58, 138];

const FALLBACK_BRANDING: CompanyBranding = {
  name: 'Company',
  address: '',
  phone: '',
  email: '',
  website: '',
  tin: '',
  vat: '',
  footerText: '',
  logoUrl: '',
  accent: DEFAULT_ACCENT,
};

// Re-read settings after this long, so edits apply without a page reload
const CACHE_MS = 60_000;

let cachedBranding: CompanyBranding | undefined;
let brandingAt = 0;
let brandingPromise: Promise<CompanyBranding> | null = null;

let cachedLogo: { url: string; dataUrl: string | null; w: number; h: number } | undefined;
let logoPromise: Promise<string | null> | null = null;

const SERVER_ORIGIN = environment.apiUrl.replace(/\/api\/?$/, '');

const absUrl = (u: string): string => {
  if (!u) return '';
  if (/^(https?:|data:)/i.test(u)) return u;
  if (u.startsWith('assets/')) return u;
  return SERVER_ORIGIN + (u.startsWith('/') ? u : '/' + u);
};

export const hexToRgb = (hex: string | undefined | null, fallback: RGB = DEFAULT_ACCENT): RGB => {
  const m = String(hex || '').trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return fallback;
  let h = m[1];
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};

/** true when white text is readable on the color */
const isDark = ([r, g, b]: RGB) => (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.62;

/** Forget cached settings + logo — call after saving Letter Template / Appearance. */
export function invalidateCompanyBranding(): void {
  cachedBranding = undefined;
  brandingAt = 0;
  brandingPromise = null;
  cachedLogo = undefined;
  logoPromise = null;
}

/** Company block for PDF headers, from the DB-driven settings. */
export function loadCompanyBranding(): Promise<CompanyBranding> {
  if (cachedBranding && Date.now() - brandingAt < CACHE_MS) return Promise.resolve(cachedBranding);
  if (brandingPromise) return brandingPromise;

  const settings = fetch(`${environment.apiUrl}/public/settings`).then((r) => r.json()).then((b) => b?.data || {});
  // Appearance logo is the fallback when no letterhead logo is set
  const theme = fetch(`${environment.apiUrl}/theme`).then((r) => r.json()).then((b) => b?.data || {}).catch(() => ({}));

  brandingPromise = Promise.all([settings, theme])
    .then(([d, t]: [any, any]) => {
      cachedBranding = {
        name: d.site_title || d.about_company_name || FALLBACK_BRANDING.name,
        address: stripHtml(d.contact_address),
        phone: d.contact_phone || '',
        email: d.contact_email || '',
        website: d.letter_website_url || d.site_url || d.contact_website || '',
        tin: d.letter_tin_number || '',
        vat: d.letter_vat_number || '',
        footerText: stripHtml(d.letter_footer_text),
        logoUrl: absUrl(d.site_logo || t.theme_logo_url || ''),
        accent: hexToRgb(d.letter_accent_color),
      };
      brandingAt = Date.now();
      return cachedBranding;
    })
    .catch(() => {
      // keep the last good values if a refresh fails
      cachedBranding = cachedBranding || FALLBACK_BRANDING;
      brandingAt = Date.now();
      return cachedBranding;
    })
    .finally(() => {
      brandingPromise = null;
    });

  return brandingPromise;
}

/** Last-loaded branding, or the neutral fallback. await loadCompanyLogo()/loadCompanyBranding() first for real values. */
export function getCompanyBrandingSync(): CompanyBranding {
  return cachedBranding || FALLBACK_BRANDING;
}

/** Accent color (letter_accent_color) for report tables/headings. */
export function brandAccent(): RGB {
  return getCompanyBrandingSync().accent;
}

function stripHtml(v: any): string {
  return String(v || '')
    .replace(/<br\s*\/?>/gi, ', ')
    .replace(/<\/p>\s*<p[^>]*>/gi, ', ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .replace(/^[,\s]+|[,\s]+$/g, '')
    .trim();
}

const toDataUrl = (url: string): Promise<string> =>
  fetch(url, { mode: 'cors' })
    .then((res) => {
      if (!res.ok) throw new Error(String(res.status));
      return res.blob();
    })
    .then(
      (blob) =>
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        }),
    );

/** Re-encodes to PNG (jsPDF can't embed webp/svg) and measures the natural size. */
const normalise = (dataUrl: string): Promise<{ dataUrl: string; w: number; h: number }> =>
  new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || 1;
      const h = img.naturalHeight || 1;
      if (/^data:image\/(png|jpe?g)/i.test(dataUrl)) return resolve({ dataUrl, w, h });
      try {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d')!.drawImage(img, 0, 0);
        resolve({ dataUrl: c.toDataURL('image/png'), w, h });
      } catch {
        resolve({ dataUrl, w, h });
      }
    };
    img.onerror = () => resolve({ dataUrl, w: 1, h: 1 });
    img.src = dataUrl;
  });

/**
 * Logo as a data URL for jsPDF — the letterhead logo from the DB, falling
 * back to the Appearance logo and finally assets/img/logo.png. Also loads the
 * company block, so `await loadCompanyLogo()` before drawLetterhead() is enough.
 */
export function loadCompanyLogo(): Promise<string | null> {
  return loadCompanyBranding().then((b) => {
    const want = b.logoUrl || 'assets/img/logo.png';
    if (cachedLogo && cachedLogo.url === want) return cachedLogo.dataUrl;
    if (logoPromise) return logoPromise;
    logoPromise = toDataUrl(want)
      .catch(() => (want !== 'assets/img/logo.png' ? toDataUrl('assets/img/logo.png') : Promise.reject()))
      .then(normalise)
      .then((r) => {
        cachedLogo = { url: want, ...r };
        return r.dataUrl;
      })
      .catch(() => {
        cachedLogo = { url: want, dataUrl: null, w: 1, h: 1 };
        return null; // reports still work without a logo
      })
      .finally(() => {
        logoPromise = null;
      });
    return logoPromise;
  });
}

export interface LetterheadOptions {
  title: string;
  subtitle: string;
  logoDataUrl: string | null;
  /** Accent rule color when none is configured in the DB. */
  barColor?: RGB;
  /** Override the DB company block (normally omitted). */
  branding?: CompanyBranding | null;
}

/**
 * Draws the official letterhead at the top of the current page and returns
 * the Y coordinate where the caller should start placing content.
 */
export function drawLetterhead(doc: jsPDF, opts: LetterheadOptions): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const b = opts.branding || cachedBranding || FALLBACK_BRANDING;
  const accent: RGB = cachedBranding || opts.branding ? b.accent : opts.barColor || DEFAULT_ACCENT;
  // Accent too light to read as text on white → use dark ink for the title
  const titleInk: RGB = isDark(accent) ? accent : [17, 24, 39];
  const ink: RGB = [17, 24, 39];
  const soft: RGB = [100, 116, 139];
  const top = 6;
  const H = 30; // header band height (no background)

  // Logo — drawn as-is so a transparent PNG stays transparent; aspect kept
  let textX = marginX;
  if (opts.logoDataUrl) {
    const box = 24;
    const ratio = cachedLogo && cachedLogo.dataUrl === opts.logoDataUrl ? cachedLogo.w / cachedLogo.h : 1;
    const w = ratio >= 1 ? Math.min(box * 1.8, box * ratio) : box * ratio;
    const h = ratio >= 1 ? w / ratio : box;
    try {
      const fmt = /^data:image\/jpe?g/i.test(opts.logoDataUrl) ? 'JPEG' : 'PNG';
      doc.addImage(opts.logoDataUrl, fmt, marginX, top + (box - h) / 2, w, h);
      textX = marginX + w + 6;
    } catch {
      // corrupt/unsupported image — text header still renders
    }
  }

  // Right: company block
  const right = pageWidth - marginX;
  const lines = [
    b.address,
    [b.phone, b.email].filter(Boolean).join('  ·  '),
    [b.website, b.tin && `TIN ${b.tin}`, b.vat && `VRN ${b.vat}`].filter(Boolean).join('  ·  '),
  ].filter(Boolean);
  const blockW = 64; // company block width — leaves room for a large title
  // Company name — large and extra bold (shrinks to fit the block)
  doc.setFont('helvetica', 'bold');
  let nameSize = 16;
  doc.setFontSize(nameSize);
  while (nameSize > 10 && doc.getTextWidth(b.name) > blockW) doc.setFontSize((nameSize -= 0.5));
  doc.setTextColor(...ink);
  doc.setDrawColor(...ink);
  doc.setLineWidth(nameSize * 0.016);
  doc.text(doc.splitTextToSize(b.name, blockW)[0], right, top + 5.5, { align: 'right', renderingMode: 'fillThenStroke' } as any);
  doc.setLineWidth(0.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...soft);
  lines.slice(0, 3).forEach((l, i) => doc.text(doc.splitTextToSize(l, blockW)[0], right, top + 11.5 + i * 4.2, { align: 'right' }));

  // Left: report title — large and extra bold (bold font + a thin stroke in
  // the same color thickens the letters); shrinks to fit beside the company block
  const maxW = Math.max(40, right - blockW - 6 - textX);
  let size = 18;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(size);
  while (size > 11 && doc.getTextWidth(opts.title) > maxW) doc.setFontSize((size -= 0.5));
  doc.setTextColor(...titleInk);
  doc.setDrawColor(...titleInk);
  doc.setLineWidth(size * 0.018);
  doc.text(doc.splitTextToSize(opts.title, maxW)[0], textX, top + 11, { renderingMode: 'fillThenStroke' } as any);
  doc.setLineWidth(0.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...soft);
  doc.text(doc.splitTextToSize(opts.subtitle || '', maxW).slice(0, 2), textX, top + 17.5);

  // Accent rule under the header instead of a filled band
  doc.setDrawColor(...accent);
  doc.setLineWidth(0.8);
  doc.line(marginX, H + 1, right, H + 1);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.2);

  doc.setTextColor(...ink);
  return H + 9;
}

/** Footer on every page: optional footer text (DB), company name, "Page X of Y". Call once, after all content. */
export function drawFooterOnAllPages(doc: jsPDF, brandName?: string): void {
  const b = cachedBranding || FALLBACK_BRANDING;
  const name = brandName || b.name;
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const pageCount = (doc as any).internal.getNumberOfPages ? (doc as any).internal.getNumberOfPages() : (doc as any).getNumberOfPages();
  const generated = new Date().toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    const pageHeight = doc.internal.pageSize.getHeight();
    doc.setDrawColor(...b.accent);
    doc.setLineWidth(0.4);
    doc.line(marginX, pageHeight - 15, pageWidth - marginX, pageHeight - 15);
    doc.setLineWidth(0.2);
    doc.setFontSize(7.2);
    doc.setTextColor(107, 114, 128);
    if (b.footerText) doc.text(doc.splitTextToSize(b.footerText, pageWidth - 2 * marginX)[0], pageWidth / 2, pageHeight - 10.5, { align: 'center' });
    doc.text(`${name} · Official document · ${generated}`, marginX, pageHeight - 6);
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - marginX, pageHeight - 6, { align: 'right' });
  }
}
