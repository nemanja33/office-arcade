import { describe, expect, it } from 'vitest';
import * as shared from './index';

describe('@office-arcade/shared', () => {
  it('loads as an empty module until the protocol ticket lands', () => {
    expect(Object.keys(shared)).toEqual([]);
  });
});
