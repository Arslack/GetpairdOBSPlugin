import { PROTOCOL_VERSION } from '@texte-distant/shared';
import { describe, expect, it } from 'vitest';
import { getVersionInfo } from './version.js';

describe('getVersionInfo', () => {
  it('exposes the server version and the shared protocol version', () => {
    expect(getVersionInfo('1.2.3')).toEqual({
      version: '1.2.3',
      protocolVersion: PROTOCOL_VERSION,
    });
  });
});
