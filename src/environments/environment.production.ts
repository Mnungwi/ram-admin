// ONE admin build for EVERY client: the backend is worked out from the
// address the admin is opened on, so nothing client-specific is compiled in.
//   admin.faridaengineering.co.tz → https://api.faridaengineering.co.tz/api
//   admin.unitedram.com           → https://api.unitedram.com/api
//   portal.unitedram.com          → https://api.unitedram.com/api
// Any other host (e.g. a bare IP while testing) falls back to the same
// host's /api — serve the backend there, or open the admin on admin.<domain>.
const ADMIN_SUBDOMAINS = ['admin.', 'portal.'];
const loc = typeof window !== 'undefined' ? window.location : null;
const host = loc?.hostname || '';
const proto = loc?.protocol || 'https:';
const adminPrefix = ADMIN_SUBDOMAINS.find((p) => host.startsWith(p));
const clientDomain = adminPrefix ? host.slice(adminPrefix.length) : host;
const apiOrigin = adminPrefix ? `${proto}//api.${clientDomain}` : loc ? loc.origin : '';

export const environment = {
  production: true,
  apiUrl: `${apiOrigin}/api`,
  // No trailing slash — resolveImage() appends a leading "/" itself.
  websiteUrl: `${proto}//${clientDomain}`,
  appName: 'Projects',
  // Local fingerprint scanner service (SecuGen WebAPI) running on the PC the
  // USB scanner is plugged into. The browser talks to it directly.
  fingerprintScannerUrl: 'https://localhost:8443'
};
