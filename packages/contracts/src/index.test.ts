import { describe, expect, it } from 'vitest';

describe('contracts', () => {
  it('can be imported', async () => {
    const module = await import('./index');
    expect(module).toBeDefined();
  });
});
