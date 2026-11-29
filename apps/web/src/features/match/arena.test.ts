import { describe, expect, it } from 'vitest';
import { eventFog } from './art/arena';

describe('capa de la arena (fase 9)', () => {
  it('la niebla espesa y el eclipse traen niebla de guerra; en aviso, todavía no', () => {
    expect(eventFog([{ id: 1, key: 'niebla', phase: 'activo', startsAt: 0, until: 10 }])).toBe(true);
    expect(eventFog([{ id: 2, key: 'eclipse', phase: 'activo', startsAt: 0, until: 10 }])).toBe(true);
    expect(eventFog([{ id: 3, key: 'niebla', phase: 'aviso', startsAt: 0, until: 10 }])).toBe(false);
    expect(eventFog([{ id: 4, key: 'calor', phase: 'activo', startsAt: 0, until: 10 }])).toBe(false);
  });
});
