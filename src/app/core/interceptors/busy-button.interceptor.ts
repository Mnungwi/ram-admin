import { HttpInterceptorFn } from '@angular/common/http';
import { EMPTY, finalize } from 'rxjs';

/**
 * Global "submitting…" state for buttons + double-submit protection.
 *
 * Every button click / form submit is remembered for a moment. When the
 * action then sends a POST/PUT/PATCH/DELETE, the clicked button gets the
 * `btn-busy` class (spinner + "Submitting…", see styles.scss) and ignores
 * further clicks until every request it started has finished — so no
 * component needs its own `saving` flag for this.
 *
 * Also drops an identical JSON request (same method, URL and body) while
 * the first one is still in flight — a second click that slipped through
 * can't create the record twice.
 *
 * Opt out on a specific button with the `data-no-busy` attribute.
 */

const BUSY = 'btn-busy';
// A request this long after the click still belongs to it (handlers may
// validate or compress a file before sending)
const CLICK_WINDOW_MS = 1500;
const BUTTON_SELECTOR = 'button, a.btn, input[type="submit"], input[type="button"], [role="button"]';

let lastButton: HTMLElement | null = null;
let lastClickAt = 0;

const LABELS: Record<string, string> = { POST: 'Submitting…', PUT: 'Saving…', PATCH: 'Saving…', DELETE: 'Deleting…' };

function installTracker(): void {
  if (typeof document === 'undefined' || (window as any).__busyButtonTracker) return;
  (window as any).__busyButtonTracker = true;

  const remember = (el: HTMLElement | null, e: Event): void => {
    if (!el || el.hasAttribute('data-no-busy')) return;
    // A busy button swallows clicks (mouse, keyboard Enter/Space, dblclick)
    if (el.classList.contains(BUSY)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    lastButton = el;
    lastClickAt = Date.now();
  };

  document.addEventListener('click', (e) => remember((e.target as Element)?.closest?.(BUTTON_SELECTOR) as HTMLElement | null, e), true);
  // Enter inside a form field submits without clicking the button
  document.addEventListener(
    'submit',
    (e) => {
      const form = e.target as HTMLFormElement;
      const btn = ((e as SubmitEvent).submitter as HTMLElement | null) || form.querySelector<HTMLElement>('button[type="submit"], button:not([type])');
      remember(btn, e);
    },
    true,
  );
}

let measureCtx: CanvasRenderingContext2D | null = null;

/** Sizes the button for spinner + label and centres the pair. */
function layoutLabel(btn: HTMLElement, label: string): void {
  const cs = getComputedStyle(btn);
  const font = parseFloat(cs.fontSize) || 14;
  measureCtx = measureCtx || document.createElement('canvas').getContext('2d');
  if (!measureCtx) return;
  measureCtx.font = `600 ${cs.fontSize} ${cs.fontFamily}`;
  const spinner = font * 1.05, gap = font * 0.45;
  const content = measureCtx.measureText(label).width + spinner + gap;
  const need = Math.ceil(content + (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0) + 2);
  if (need > btn.offsetWidth) {
    btn.dataset['busyMinWidth'] = btn.style.minWidth;
    btn.style.minWidth = `${need}px`;
  }
  const width = Math.max(need, btn.offsetWidth);
  btn.style.setProperty('--busy-spin-left', `${Math.round((width - content) / 2)}px`);
  btn.classList.add('btn-busy-label');
}

/** Marks the recently clicked button busy; returns the function that releases it. */
function markClickedButton(method: string): (() => void) | null {
  const btn = lastButton;
  if (!btn || !btn.isConnected || Date.now() - lastClickAt > CLICK_WINDOW_MS) return null;
  const count = Number(btn.dataset['busyCount'] || 0) + 1;
  btn.dataset['busyCount'] = String(count);
  if (count === 1) {
    btn.style.setProperty('--busy-color', getComputedStyle(btn).color);
    btn.dataset['busyLabel'] = LABELS[method] || 'Working…';
    // Buttons with text show "Submitting…" (widened if needed);
    // icon-only buttons just get the spinner
    if ((btn.textContent || '').trim() && btn.offsetWidth >= 48) layoutLabel(btn, btn.dataset['busyLabel']);
    btn.classList.add(BUSY);
    btn.setAttribute('aria-busy', 'true');
    btn.setAttribute('aria-disabled', 'true');
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const left = Number(btn.dataset['busyCount'] || 1) - 1;
    if (left > 0) {
      btn.dataset['busyCount'] = String(left);
      return;
    }
    delete btn.dataset['busyCount'];
    delete btn.dataset['busyLabel'];
    if ('busyMinWidth' in btn.dataset) {
      btn.style.minWidth = btn.dataset['busyMinWidth'] || '';
      delete btn.dataset['busyMinWidth'];
    }
    btn.style.removeProperty('--busy-spin-left');
    btn.classList.remove(BUSY, 'btn-busy-label');
    btn.style.removeProperty('--busy-color');
    btn.removeAttribute('aria-busy');
    btn.removeAttribute('aria-disabled');
  };
}

const inFlight = new Set<string>();

function requestKey(method: string, url: string, body: unknown): string | null {
  // Uploads (FormData/Blob) to the same URL are often legitimately parallel
  if (body instanceof FormData || body instanceof Blob || body instanceof ArrayBuffer) return null;
  try {
    return `${method} ${url} ${body == null ? '' : JSON.stringify(body)}`;
  } catch {
    return null;
  }
}

installTracker();

export const busyButtonInterceptor: HttpInterceptorFn = (req, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next(req);

  const key = requestKey(req.method, req.urlWithParams, req.body);
  if (key && inFlight.has(key)) return EMPTY; // duplicate of a request still running
  if (key) inFlight.add(key);

  const release = markClickedButton(req.method);
  return next(req).pipe(
    finalize(() => {
      if (key) inFlight.delete(key);
      release?.();
    }),
  );
};
