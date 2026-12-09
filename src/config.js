// -----------------------------------------------------------------------------
// Integration configuration, filled in by the user from the manifest
// `config_schema`. This module provides the defaults and normalizes the
// received object, so the rest of the code never deals with `undefined`.
// -----------------------------------------------------------------------------

// Defaults: they MUST stay consistent with the manifest `default` values.
export const DEFAULT_CONFIG = {
  host: '',
  port: 10001,
  // Primary addresses of the meters, "1, 2, 5-8" (M-Bus allows 0 to 250).
  addresses: '1',
  // Seconds between two reads of a meter. Gladys polls at most once a minute:
  // slower intervals are applied by skipping polls (see createPoller).
  poll_frequency: 900,
  // Seconds to wait for a meter to answer (M-Bus is slow: 2400 baud).
  timeout: 8,
};

export const MAX_ADDRESS = 250;

/**
 * Parse "1, 2, 5-8" into a sorted list of unique primary addresses (0-250).
 * Invalid pieces are ignored.
 */
export function parseAddresses(text) {
  const found = new Set();
  for (const piece of String(text ?? '').split(/[\s,;]+/)) {
    const range = piece.match(/^(\d{1,3})(?:-(\d{1,3}))?$/);
    if (!range) continue;
    const from = Number(range[1]);
    const to = range[2] === undefined ? from : Number(range[2]);
    for (let a = from; a <= Math.min(to, MAX_ADDRESS); a += 1) found.add(a);
  }
  return [...found].sort((a, b) => a - b);
}

const numberOr = (value, fallback) => {
  const n = Number(value);
  return value === undefined || value === null || value === '' || Number.isNaN(n) ? fallback : n;
};

/**
 * Merge the user config with the defaults.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  return {
    ...DEFAULT_CONFIG,
    ...raw,
    host: String(raw.host ?? DEFAULT_CONFIG.host).trim(),
    // Config may arrive as strings from a form.
    port: numberOr(raw.port, DEFAULT_CONFIG.port),
    addresses: String(raw.addresses ?? DEFAULT_CONFIG.addresses),
    poll_frequency: numberOr(raw.poll_frequency, DEFAULT_CONFIG.poll_frequency),
    timeout: numberOr(raw.timeout, DEFAULT_CONFIG.timeout),
  };
}
