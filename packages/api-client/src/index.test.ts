import { describe, expect, it } from 'vitest';

describe('api-client', () => {
  it('can be imported', async () => {
    const module = await import('./index');
    expect(module).toBeDefined();
  });
});
