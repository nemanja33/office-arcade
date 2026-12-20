import { describe, expect, it } from 'vitest';
import * as shared from '@office-arcade/shared';

describe('server package', () => {
  it('resolves @office-arcade/shared through the workspace alias', () => {
    expect(shared).toBeDefined();
  });
});
