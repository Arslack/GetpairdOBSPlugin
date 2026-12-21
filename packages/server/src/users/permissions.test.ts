import { describe, expect, it } from 'vitest';
import { mayCall, routeAccess } from './permissions.js';

describe('routeAccess', () => {
  it('lets an operator read and keeps changes for administrators by default', () => {
    expect(routeAccess('GET', undefined)).toBe('operator');
    expect(routeAccess('HEAD', undefined)).toBe('operator');
    expect(routeAccess('POST', undefined)).toBe('admin');
    expect(routeAccess('DELETE', undefined)).toBe('admin');
  });

  it('keeps the access declared on the route', () => {
    expect(routeAccess('GET', 'admin')).toBe('admin');
    expect(routeAccess('POST', 'operator')).toBe('operator');
    expect(routeAccess('GET', 'public')).toBe('public');
  });
});

describe('mayCall', () => {
  it('lets anyone call a public route', () => {
    expect(mayCall(null, 'public')).toBe(true);
  });

  it('needs a session for the other routes', () => {
    expect(mayCall(null, 'operator')).toBe(false);
    expect(mayCall(null, 'admin')).toBe(false);
  });

  it('lets an administrator call everything and an operator only its routes', () => {
    expect(mayCall('admin', 'admin')).toBe(true);
    expect(mayCall('admin', 'operator')).toBe(true);
    expect(mayCall('operator', 'operator')).toBe(true);
    expect(mayCall('operator', 'admin')).toBe(false);
  });
});
