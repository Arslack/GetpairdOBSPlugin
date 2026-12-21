import { describe, expect, it } from 'vitest';
import { isAllowed } from './permissions.js';

describe('isAllowed', () => {
  it('lets an administrator do everything', () => {
    expect(isAllowed('admin', 'DELETE', '/api/sources/:id', undefined)).toBe(true);
    expect(isAllowed('admin', 'POST', '/api/users', {})).toBe(true);
  });

  it('lets an operator read everything but the accounts', () => {
    expect(isAllowed('operator', 'GET', '/api/sources', undefined)).toBe(true);
    expect(isAllowed('operator', 'GET', '/api/stations/:id/fields', undefined)).toBe(true);
    expect(isAllowed('operator', 'GET', '/api/users', undefined)).toBe(false);
    expect(isAllowed('operator', 'GET', '/api/users/:id', undefined)).toBe(false);
  });

  it('lets an operator run the show, log a Source in and test it', () => {
    for (const [method, route] of [
      ['PUT', '/api/stations/:id/fields/:fieldId/value'],
      ['DELETE', '/api/stations/:id/fields/:fieldId/value'],
      ['POST', '/api/stations/:id/fields/:fieldId/answer'],
      ['PATCH', '/api/stations/:id/fields/:fieldId'],
      ['POST', '/api/stations/:id/manual'],
      ['POST', '/api/stations/:id/slots/:slotId/lock'],
      ['POST', '/api/sources/:id/login'],
      ['POST', '/api/sources/:id/test'],
      ['PUT', '/api/me/password'],
      ['POST', '/api/logout'],
    ] as const) {
      expect(isAllowed('operator', method, route, {}), `${method} ${route}`).toBe(true);
    }
  });

  it('refuses an operator the settings', () => {
    for (const [method, route] of [
      ['POST', '/api/sources'],
      ['PUT', '/api/sources/:id'],
      ['POST', '/api/sources/:id/logout'],
      ['DELETE', '/api/stations/:id'],
      ['POST', '/api/stations/:id/token'],
      ['DELETE', '/api/stations/:id/slots/:slotId'],
      ['PUT', '/api/settings/server'],
      ['POST', '/api/users'],
      ['POST', '/api/setup'],
    ] as const) {
      expect(isAllowed('operator', method, route, {}), `${method} ${route}`).toBe(false);
    }
  });

  it('lets an operator change only the target of a slot', () => {
    const route = '/api/stations/:id/slots/:slotId';
    expect(isAllowed('operator', 'PUT', route, { target: { kind: 'table', table: '3' } })).toBe(
      true,
    );
    expect(isAllowed('operator', 'POST', route, { target: null })).toBe(true);
    expect(isAllowed('operator', 'PUT', route, { target: null, label: 'x' })).toBe(false);
    expect(isAllowed('operator', 'PUT', route, { onNewRound: 'keep' })).toBe(false);
    expect(isAllowed('operator', 'PUT', route, null)).toBe(false);
    expect(isAllowed('operator', 'PUT', route, [])).toBe(false);
  });
});
