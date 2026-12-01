import { describe, expect, it } from 'vitest';
import type { ComputeJobDTO } from '@ceniza/shared';
import { ComputeBroker } from '../src/modules/compute/broker';

/** Broker con relojes y envíos de mentira: se puede probar sin servidor ni base de datos. */
function setup(host = 'u-host', opts = {}) {
  const sent: { to: string; ev: string; p: unknown }[] = [];
  const told: { user: string; ev: string; p: unknown }[] = [];
  const saved: { user: string; slot: string; bytes: number }[] = [];
  const timers = new Map<number, () => void>();
  let tid = 0;
  const b = new ComputeBroker(
    {
      emit: (to, ev, p) => sent.push({ to, ev, p }),
      notifyUser: (user, ev, p) => told.push({ user, ev, p }),
      savePiece: async (user, slot, _label, buf) => {
        if (buf.length < 8) throw new Error('La pieza no es una imagen válida');
        saved.push({ user, slot, bytes: buf.length });
        return { id: `p${saved.length}`, slot, label: _label, createdAt: 'ahora' };
      },
      setTimer: (fn) => (timers.set(++tid, fn), tid),
      clearTimer: (t) => timers.delete(t as number),
    },
    () => host,
    opts,
  );
  const jobs = () => sent.filter((s) => s.ev === 'compute:job').map((s) => ({ to: s.to, job: s.p as ComputeJobDTO }));
  const fire = () => [...timers.values()].forEach((f) => f());
  return { b, sent, jobs, fire, timers, told, saved };
}

/** La situación de un trabajo de frases (los de piezas no tienen). */
const sit = (j: ComputeJobDTO) => (j.kind === 'frases' ? j.situation : null);
const flush = () => new Promise((r) => setTimeout(r, 0));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64').toString('base64');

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
    expect(sit(jobs()[1].job)).toBe(sit(a));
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
    expect(sit(jobs()[1].job)).toBe(sit(jobs()[0].job));
  });
});

describe('piezas encargadas a quien presta su GPU (0.9.2)', () => {
  it('se encargan a quien puede generarlas, antes que las frases, y se guardan para quien las pidió', async () => {
    const { b, jobs, told, saved } = setup();
    expect(() => b.requestPiece({ userId: 'u-ana', slot: 'gafas', desc: 'gafas de aviador', init: null })).toThrow(/Nadie/);
    b.setPersonalities(['agresivo']);
    b.offer('s-host', 'u-host', { lenguaje: true, pieza: true });
    // Ya hace frases; la pieza espera a que acabe ese trabajo y va antes que la siguiente tanda.
    expect(b.requestPiece({ userId: 'u-ana', slot: 'gafas', desc: 'gafas de aviador', init: null }).ahead).toBe(0);
    expect(() => b.requestPiece({ userId: 'u-ana', slot: 'marca', desc: 'otra', init: null })).toThrow(/Ya tienes/);
    const f = jobs()[0].job;
    b.result('s-host', { id: f.id, lines: ['Te huelo, {objetivo}.'] });
    const p = jobs()[1].job;
    expect(p.kind).toBe('pieza');
    if (p.kind !== 'pieza') return;
    expect(p.prompt).toMatch(/^gafas de aviador, pair of glasses/);
    expect(p.init).toBeNull();
    b.result('s-host', { id: p.id, png: PNG });
    await flush();
    expect(saved).toEqual([{ user: 'u-ana', slot: 'gafas', bytes: Buffer.from(PNG, 'base64').length }]);
    expect(told.at(-1)).toMatchObject({ user: 'u-ana', ev: 'compute:pieceDone', p: { ok: true, piece: { id: 'p1', slot: 'gafas' } } });
    // Y vuelve a las frases.
    expect(jobs()[2].job.kind).toBe('frases');
  });

  it('una pieza que no vale o que no llega se reintenta una vez; si tampoco, se avisa del fallo', async () => {
    const { b, jobs, told, fire } = setup('u-host', { pieceDeadlineMs: 1000 });
    b.offer('s-host', 'u-host', { lenguaje: false, pieza: true });
    b.requestPiece({ userId: 'u-ana', slot: 'tocado', desc: 'corona de astas', init: 'data:image/webp;base64,AAAA' });
    const first = jobs()[0].job;
    b.result('s-host', { id: first.id, png: 'AAAA' }); // demasiado pequeña: no es una imagen
    await flush();
    const second = jobs()[1].job;
    expect(second.kind === 'pieza' && second.init).toBe('data:image/webp;base64,AAAA');
    fire(); // vence el plazo
    await flush();
    expect(told.at(-1)).toMatchObject({ user: 'u-ana', ev: 'compute:pieceDone', p: { ok: false, slot: 'tocado' } });
    // Quien no puede generar piezas no recibe encargos.
    b.offer('s-host', 'u-host', { lenguaje: true, pieza: false });
    expect(() => b.requestPiece({ userId: 'u-beto', slot: 'marca', desc: 'una llama', init: null })).toThrow(/Nadie/);
  });
});
