// Zero-cookie, zero-network pSEO landing attribution capture for EFW2Sheet Local.
// Captures allowlisted UTM source/campaign via offline-license.mjs and strips tracking query params.

import { resolveAttribution } from './offline-license.mjs';

export const PSEO_ATTRIBUTION_STORAGE_KEY = 'efw2sheet_attr_v1';
export const UTM_STRIP_PARAMS = Object.freeze(['utm_source', 'source', 'utm_campaign']);

export function capturePseoAttribution(win, opts = {}) {
  const loc = win && win.location ? win.location : null;
  if (!loc) return { attribution: { source: '', campaign: '' }, cleaned: false, cleanUrl: '' };

  const search = String(loc.search || '');
  const storageKey = opts.storageKey || PSEO_ATTRIBUTION_STORAGE_KEY;
  const resolveOpts = { storageKey };
  if (opts.storage !== undefined) resolveOpts.storage = opts.storage;

  const attribution = resolveAttribution(search, resolveOpts);
  let cleaned = false;
  let cleanUrl = `${loc.pathname || '/'}${search}${loc.hash || ''}`;

  try {
    const params = new URLSearchParams(search);
    let touched = false;
    for (const key of UTM_STRIP_PARAMS) {
      if (params.has(key)) {
        params.delete(key);
        touched = true;
      }
    }
    if (touched) {
      const nextSearch = params.toString();
      cleanUrl = `${loc.pathname || '/'}${nextSearch ? `?${nextSearch}` : ''}${loc.hash || ''}`;
      if (win.history && typeof win.history.replaceState === 'function') {
        win.history.replaceState({}, '', cleanUrl);
        cleaned = true;
      }
    }
  } catch { /* ignore restricted history/URL environments */ }

  return { attribution, cleaned, cleanUrl };
}

if (typeof window !== 'undefined' && window.location) {
  capturePseoAttribution(window);
}
