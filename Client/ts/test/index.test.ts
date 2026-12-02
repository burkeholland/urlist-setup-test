import { describe, expect, it } from 'vitest';
import * as urlist from '../src/index';

describe('bridge entry point', () => {
  it('exposes a module namespace for the global `urlist`', () => {
    expect(typeof urlist).toBe('object');
  });
});
