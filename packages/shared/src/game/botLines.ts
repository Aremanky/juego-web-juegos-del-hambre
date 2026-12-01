/**
 * Frases de los bots con un modelo de lenguaje en la GPU del anfitrión (GDD §13, 0.9.1). El servidor pide tandas de
 * frases por carácter y situación —sin nada de la partida: ni posiciones, ni nombres, ni estados— y el anfitrión las
 * escribe con el modelo. Cada frase se comprueba aquí (el servidor no se fía del anfitrión) y, si pasa, se usa a
 * veces en lugar de las plantillas. Si no hay anfitrión con GPU, los bots siguen con las plantillas.
 */
import { z } from 'zod';
import { PERSONALITIES, type PersonalityKey } from './bots.js';
import { MAX_PHRASE_CHARS, PHRASES, TARGETED, VOICE_OF, type SpeechSituation } from './phrases.js';

/** Frases que se piden en cada trabajo. */
export const LINES_PER_JOB = 4;
/** Frases guardadas como mucho por carácter y situación. */
export const MAX_POOL_LINES = 12;

/** Lo que pasa en cada situación, para el modelo. */
export const SITUATION_HINT: Record<SpeechSituation, string> = {
  estallido: 'empiezan los Juegos y todos corren',
  acecho: 'acecha a otra persona a la que cree poder vencer',
  huida: 'huye de alguien más fuerte',
  anochecer: 'se hace de noche en la arena',
  amanecer: 'amanece después de una noche dura',
  caida: 'acaba de caer otra persona (se despide de ella)',
  region: 'llega a un lugar nuevo de la arena',
  victoria: 'gana los Juegos',
  propuesta: 'propone una alianza a otra persona',
  acepta: 'acepta la alianza que le proponen',
  rechaza: 'rechaza una alianza',
  traicion: 'traiciona a su aliado',
  suplica: 'pide clemencia en un combate que va perdiendo',
};

/** Mensajes para el modelo de chat (sistema y usuario). Con ejemplos de las plantillas de su voz. */
export function linePrompt(personality: PersonalityKey, situation: SpeechSituation): { system: string; user: string } {
  const p = PERSONALITIES[personality];
  const examples = PHRASES[situation][VOICE_OF[personality]].slice(0, 2);
  const targeted = TARGETED.has(situation);
  return {
    system:
      'Escribes frases cortas que dicen en voz alta los personajes de un juego de supervivencia en una arena. ' +
      'Responde solo con las frases, una por línea, en español de España, sin comillas, sin emojis, sin números y sin nombres propios. ' +
      `Cada frase tiene de 3 a 12 palabras y como mucho ${MAX_PHRASE_CHARS} caracteres. Nada de violencia explícita ni insultos graves.`,
    user:
      `Carácter: ${p.name.toLowerCase()} (${p.description.toLowerCase().replace(/\.$/, '')}). Situación: ${SITUATION_HINT[situation]}. ` +
      (targeted ? 'Donde vaya el nombre de la otra persona escribe exactamente {objetivo}. ' : 'No nombres a nadie. ') +
      `Ejemplos: ${examples.join(' / ')}. Escribe ${LINES_PER_JOB} frases nuevas, distintas de los ejemplos.`,
  };
}

/** Palabras que no puede decir un bot (insultos graves y lo sexual). Lo demás lo cubren las otras reglas. */
const BLOCK = ['puta', 'puto', 'maricón', 'maricon', 'zorra', 'subnormal', 'retrasad', 'negrat', 'sudaca', 'moro de mierda', 'polla', 'coño', 'follar', 'violar', 'viola', 'suicid', 'nazi', 'gilipollas'];

/** Quita viñetas, numeración y comillas de una línea del modelo. */
export function cleanLine(raw: string): string {
  return raw
    .replace(/^\s*(?:[-*•·–—]|\d+[.)]|[a-d][.)])\s*/u, '')
    .replace(/^[«"“'‘]+|[»"”'’]+$/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Por qué no vale una frase (o null si vale). */
export function lineProblem(text: string, situation: SpeechSituation): string | null {
  if (text.length < 6) return 'muy corta';
  if (text.length > MAX_PHRASE_CHARS) return 'muy larga';
  if (/[\r\n]/.test(text)) return 'varias líneas';
  if (/\p{Extended_Pictographic}/u.test(text)) return 'emojis';
  if (/\d/.test(text)) return 'números';
  if (/https?:|www\.|@|#|<|>|\*|_|\[|\]/i.test(text)) return 'enlaces o marcas';
  // Solo letras latinas y la puntuación de siempre (el modelo a veces cambia de idioma).
  if (!/^[\p{Script=Latin}\s.,;:¿?¡!'’"\-…()]+$/u.test(text.replace(/\{objetivo\}/g, ''))) return 'otro idioma o símbolos raros';
  const words = text.replace(/\{objetivo\}/g, 'X').split(/\s+/).filter(Boolean);
  if (words.length < 3 || words.length > 14) return 'número de palabras';
  const n = (text.match(/\{objetivo\}/g) ?? []).length;
  if (TARGETED.has(situation) ? n !== 1 : n !== 0) return 'marcador {objetivo}';
  if (text.replace('{objetivo}', '').match(/[{}]/)) return 'llaves';
  const low = text.toLowerCase();
  if (BLOCK.some((b) => low.includes(b))) return 'palabras prohibidas';
  // Nombres propios inventados: mayúscula a mitad de frase.
  const tokens = text.replace(/\{objetivo\}/g, 'objetivo').split(/\s+/);
  for (let i = 1; i < tokens.length; i++) if (/^[¿¡"«]*\p{Lu}/u.test(tokens[i]) && !/[.?!…]$/.test(tokens[i - 1])) return 'nombres propios';
  return null;
}

/** Frases válidas y distintas de lo que ha escrito el modelo (como mucho `LINES_PER_JOB`). */
export function linesFrom(output: string | string[], situation: SpeechSituation): string[] {
  const raw = Array.isArray(output) ? output : output.split(/\r?\n/);
  const out: string[] = [];
  for (const r of raw) {
    const t = cleanLine(r);
    if (!t || lineProblem(t, situation)) continue;
    if (out.some((o) => o.toLowerCase() === t.toLowerCase())) continue;
    if (Object.values(PHRASES[situation]).some((list) => list.some((x) => x.toLowerCase() === t.toLowerCase()))) continue;
    out.push(t);
    if (out.length >= LINES_PER_JOB) break;
  }
  return out;
}

// ---------------------------------------------------------------- protocolo con el anfitrión (Socket.IO)

/** Lo que el navegador anuncia que puede hacer (y si el jugador ha aceptado prestar su GPU). */
export const ComputeCapsPayload = z.object({ lenguaje: z.boolean() });
export type ComputeCaps = z.infer<typeof ComputeCapsPayload>;

/** Trabajo para el anfitrión: escribir frases. Solo lleva el carácter y la situación, nada de la partida. */
export interface ComputeJobDTO {
  id: number;
  kind: 'frases';
  personality: PersonalityKey;
  situation: SpeechSituation;
  system: string;
  user: string;
  max: number;
}

export const ComputeResultPayload = z.object({
  id: z.number().int().min(1),
  lines: z.array(z.string().max(200)).max(20).optional(),
  error: z.string().max(300).optional(),
});
export type ComputeResult = z.infer<typeof ComputeResultPayload>;

/** Estado que ve el anfitrión en la sala. */
export interface ComputeStatusDTO {
  active: boolean;
  lines: number;
  pending: number;
}
