import { PROTOCOL_VERSION } from '@texte-distant/shared';
import { describe, expect, it } from 'vitest';
import { getVersionInfo } from './version.js';

describe('getVersionInfo', () => {
  it('exposes the server version and the shared protocol version', () => {
    expect(getVersionInfo('1.2.3', null)).toEqual({
      version: '1.2.3',
      protocolVersion: PROTOCOL_VERSION,
      update: null,
    });
    const update = { version: '1.3.0', url: 'https://github.com/x' };
    expect(getVersionInfo('1.2.3', update).update).toBe(update);
  });
});
