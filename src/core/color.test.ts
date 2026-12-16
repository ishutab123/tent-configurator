import { describe, expect, it } from 'vitest';
import { normalizeHex, parseColorInput } from './color';

describe('color input', () => {
  it('normalizes short and prefixed hex values', () => {
    expect(normalizeHex('#ABC')).toBe('#aabbcc');
    expect(normalizeHex('e4002b')).toBe('#e4002b');
    expect(normalizeHex('nope')).toBeNull();
  });

  it('resolves Pantone names with or without the suffix', () => {
    expect(parseColorInput('Pantone 185 C')?.hex).toBe('#e4002b');
    expect(parseColorInput('185')?.hex).toBe('#e4002b');
    expect(parseColorInput('Pantone 999 C')).toBeNull();
  });
});
