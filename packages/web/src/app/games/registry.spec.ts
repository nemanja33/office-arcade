import * as shared from '@office-arcade/shared';
import { gameRegistry } from './registry';

describe('gameRegistry', () => {
  it('starts empty', () => {
    expect(Object.keys(gameRegistry)).toEqual([]);
  });

  it('resolves @office-arcade/shared through the workspace alias', () => {
    expect(shared).toBeDefined();
  });
});
