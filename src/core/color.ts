import type { ColorSpec } from './types';

/** Small approximate Pantone library. A real integration would call a colour service. */
const PANTONE: Record<string, string> = {
  '185 c': '#e4002b',
  '143 c': '#f1b434',
  '116 c': '#ffcd00',
  '021 c': '#fe5000',
  '485 c': '#da291c',
  '1795 c': '#d22630',
  '286 c': '#0033a0',
  '300 c': '#005eb8',
  '072 c': '#10069f',
  '347 c': '#009a44',
  '354 c': '#00b140',
  '877 c': '#8a8d8f',
  'black c': '#2d2926',
  white: '#ffffff',
};

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function normalizeHex(input: string): string | null {
  const m = HEX.exec(input.trim());
  if (!m) return null;
  let h = m[1].toLowerCase();
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  return `#${h}`;
}

/** Accepts "#e4002b", "e4002b" or "Pantone 185 C". */
export function parseColorInput(input: string): ColorSpec | null {
  // A bare number like "185" is far more likely a Pantone code than a 3-digit hex.
  const bareNumber = /^\d{3,4}$/.test(input.trim());
  const hex = bareNumber ? null : normalizeHex(input);
  if (hex) return { hex };
  const key = input.toLowerCase().replace(/pantone|pms/g, '').replace(/\s+/g, ' ').trim();
  const match = PANTONE[key] ?? PANTONE[`${key} c`];
  return match ? { hex: match, pantone: `Pantone ${key.toUpperCase()}${PANTONE[key] ? '' : ' C'}` } : null;
}
