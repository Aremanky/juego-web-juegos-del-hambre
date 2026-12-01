import { describe, expect, it } from 'vitest';
import { LINES_PER_JOB, cleanLine, lineProblem, linePrompt, linesFrom } from './botLines.js';
import { PHRASES } from './phrases.js';

describe('frases de los bots con modelo de lenguaje (GDD §13)', () => {
  it('lo que se le pide al modelo no lleva nada de la partida y sí ejemplos de su voz', () => {
    const p = linePrompt('agresivo', 'acecho');
    expect(p.user).toContain('{objetivo}');
    expect(p.user).toContain(PHRASES.acecho.fiero[0]);
    expect(p.system).toMatch(/sin nombres propios/);
    expect(linePrompt('pacifico', 'anochecer').user).toContain('No nombres a nadie');
  });

  it('limpia viñetas, números y comillas', () => {
    expect(cleanLine('1. «Te veo, {objetivo}.»')).toBe('Te veo, {objetivo}.');
    expect(cleanLine('- La noche es mía ')).toBe('La noche es mía');
    expect(cleanLine('• "Corre, corre"')).toBe('Corre, corre');
  });

  it('rechaza lo que no vale: largo, otro idioma, sin marcador, nombres, insultos, emojis o números', () => {
    expect(lineProblem('Te veo, {objetivo}. No corras.', 'acecho')).toBeNull();
    expect(lineProblem('La noche cae y yo sigo aquí.', 'anochecer')).toBeNull();
    expect(lineProblem('¡Ya es mía, {objetivo}!', 'acecho')).toBeNull();
    expect(lineProblem('Te veo, pequeño.', 'acecho')).toBe('marcador {objetivo}');
    expect(lineProblem('La noche, {objetivo}, es larga.', 'anochecer')).toBe('marcador {objetivo}');
    expect(lineProblem('我会找到你 {objetivo}', 'acecho')).toBe('otro idioma o símbolos raros');
    expect(lineProblem('Ven aquí, {objetivo}, que te espera Marta.', 'acecho')).toBe('nombres propios');
    expect(lineProblem('Eres un subnormal, {objetivo}.', 'acecho')).toBe('palabras prohibidas');
    expect(lineProblem('Tengo 3 flechas para ti, {objetivo}.', 'acecho')).toBe('números');
    expect(lineProblem('Hola 🔥 {objetivo} qué tal', 'acecho')).toBe('emojis');
    expect(lineProblem('Esta frase es demasiado larga para un bocadillo de la partida, {objetivo}, de verdad.', 'acecho')).toBe('muy larga');
    expect(lineProblem('Mira https://x.y {objetivo} ya', 'acecho')).toBe('enlaces o marcas');
  });

  it('de la salida del modelo salen como mucho cuatro frases válidas y distintas, sin las plantillas', () => {
    const out = ['Aquí tienes cuatro frases:', '1. Te huelo, {objetivo}.', '2. Te huelo, {objetivo}.', `3. ${PHRASES.acecho.fiero[0]}`, '4. No hay escondite, {objetivo}.', '5. Ya eres mío, {objetivo}.', '6. Sigue andando, {objetivo}.', '7. Una más, {objetivo}.'].join('\n');
    const lines = linesFrom(out, 'acecho');
    expect(lines).toEqual(['Te huelo, {objetivo}.', 'No hay escondite, {objetivo}.', 'Ya eres mío, {objetivo}.', 'Sigue andando, {objetivo}.']);
    expect(lines.length).toBe(LINES_PER_JOB);
  });
});
