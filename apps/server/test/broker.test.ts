import { describe, expect, it } from 'vitest';
import type { ComputeJobDTO } from '@ceniza/shared';
import { ComputeBroker } from '../src/modules/compute/broker';

/** Broker con relojes y envíos de mentira: se puede probar sin servidor ni base de datos. */
function setup(host = 'u-host', opts = {}) {
  const sent: { to: string; ev: string; p: unknown }[] = [];
  const timers = new Map<number, () => void>();
  let tid = 0;
  const b = new ComputeBroker(
    {
      emit: (to, ev, p) => sent.push({ to, ev, p }),
      setTimer: (fn) => (timers.set(++tid, fn), tid),
      clearTimer: (t) => timers.delete(t as number),
    },
    () => host,
    opts,
  );
  const jobs = () => sent.filter((s) => s.ev === 'compute:job').map((s) => ({ to: s.to, job: s.p as ComputeJobDTO }));
  const fire = () => [...timers.values()].forEach((f) => f());
  return { b, sent, jobs, fire, timers };
}

describe('cómputo en la GPU del anfitrión (GDD §13 y §17)', () => {
  it('pide frases al anfitrión de una en una, solo por carácter y situación, y guarda las que valen', () => {
    const { b, jobs } = setup();
    b.setPersonalities(['agresivo', 'agresivo', 'pacifico']);
    expect(jobs()).toHaveLength(0);
    b.offer('s-guest', 'u-guest', { lenguaje: true });
    b.offer('s-host', 'u-host', { lenguaje: true });
    // El primero que se ofreció ya tiene uno; el siguiente ya va al anfitrión.
    const [first] = jobs();
    expect(first.to).toBe('s-guest');
    expect(Object.keys(first.job).sort()).toEqual(['id', 'kind', 'max', 'personality', 'situation', 'system', 'user']);
    b.result('s-guest', { id: first.job.id, lines: ['Te huelo, {objetivo}.', 'Sin marcador no vale.', '我会找到你 {objetivo}'] });
    expect(b.pool.agresivo?.acecho).toEqual(['Te huelo, {objetivo}.']);
    const second = jobs()[1];
    expect(second.to).toBe('s-host');
    // Una respuesta de otro socket o de otro trabajo no cuenta.
    b.result('s-guest', { id: second.job.id, lines: ['Te huelo otra vez, {objetivo}.'] });
    b.result('s-host', { id: 999, lines: ['Te huelo otra vez, {objetivo}.'] });
    expect(jobs()).toHaveLength(2);
  });

  it('si vence el plazo o el anfitrión se va, el trabajo vuelve a la cola y lo hace otro', () => {
    const { b, jobs, fire } = setup('u-host', { maxFailures: 2 });
    b.setPersonalities(['cauteloso']);
    b.offer('s-host', 'u-host', { lenguaje: true });
    const a = jobs()[0].job;
    b.detach('s-host');
    b.offer('s-2', 'u-2', { lenguaje: true });
    expect(jobs()[1].job.situation).toBe(a.situation);
    expect(jobs()[1].to).toBe('s-2');
    fire();
    expect(jobs()[2].to).toBe('s-2');
    fire();
    // Dos fallos seguidos: ya no se le pide nada más a ese dispositivo.
    const n = jobs().length;
    fire();
    expect(jobs().length).toBe(n);
  });

  it('sin nadie con GPU no se pide nada, y quien deja de ofrecerla sale', () => {
    const { b, jobs } = setup();
    b.setPersonalities(['explorador']);
    b.offer('s-host', 'u-host', { lenguaje: false });
    expect(jobs()).toHaveLength(0);
    b.offer('s-host', 'u-host', { lenguaje: true });
    expect(jobs()).toHaveLength(1);
    b.offer('s-host', 'u-host', { lenguaje: false });
    b.offer('s-x', 'u-x', { lenguaje: true });
    expect(jobs()[1].to).toBe('s-x');
    expect(jobs()[1].job.situation).toBe(jobs()[0].job.situation);
  });
});
