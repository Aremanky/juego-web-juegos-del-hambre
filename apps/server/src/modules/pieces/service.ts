import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { and, count, desc, eq, inArray } from 'drizzle-orm';
import { PIECE_MAX_BYTES, PIECE_PX, cleanText, type Character, type PieceDTO, type PieceSlotGen } from '@ceniza/shared';
import type { DB } from '../../db/client';
import { characterTemplates, generatedPieces } from '../../db/schema';
import type { AppConfig } from '../../config';
import { badRequest, limitReached, notFound } from '../../lib/errors';
import { randomToken } from '../../lib/util';

/**
 * Piezas generadas (GDD §5.9, paso 5): el editor las crea con la GPU del jugador, las controla y las sube aquí como
 * PNG con transparencia del tamaño de su ranura. Se guardan como las fotos (UPLOAD_DIR), las ve cualquiera con
 * sesión (otros jugadores las ven en tu figura) y solo su dueño las pone o las borra.
 */
export class PieceService {
  constructor(
    private readonly db: DB,
    private readonly cfg: AppConfig,
  ) {}

  filePath(userId: string, id: string): string {
    return join(this.cfg.uploadDir, 'pieces', userId, `${id}.png`);
  }

  async list(userId: string): Promise<PieceDTO[]> {
    const rows = await this.db.select().from(generatedPieces).where(eq(generatedPieces.userId, userId)).orderBy(desc(generatedPieces.createdAt));
    return rows.map((r: typeof generatedPieces.$inferSelect) => ({ id: r.id, slot: r.slot as PieceSlotGen, label: r.label, createdAt: r.createdAt.toISOString() }));
  }

  /** Comprueba el PNG (tamaño de la ranura, transparencia, peso) y lo guarda sin metadatos. */
  async create(userId: string, slot: PieceSlotGen, label: string, buf: Buffer): Promise<PieceDTO> {
    if (buf.length > PIECE_MAX_BYTES) throw badRequest(`La pieza pesa demasiado (máximo ${Math.round(PIECE_MAX_BYTES / 1024)} KB)`);
    const meta = await sharp(buf)
      .metadata()
      .catch(() => null);
    if (!meta) throw badRequest('La pieza no es una imagen válida');
    const px = PIECE_PX[slot];
    if (meta.format !== 'png') throw badRequest('La pieza tiene que ser un PNG');
    if (meta.width !== px || meta.height !== px) throw badRequest(`La pieza tiene que medir ${px}×${px}`);
    if (!meta.hasAlpha) throw badRequest('La pieza tiene que tener transparencia');
    const [{ n }] = (await this.db.select({ n: count() }).from(generatedPieces).where(eq(generatedPieces.userId, userId))) as [{ n: number }];
    if (n >= this.cfg.MAX_PIECES_PER_USER) throw limitReached(`Como mucho ${this.cfg.MAX_PIECES_PER_USER} piezas generadas: borra alguna`);
    const clean = await sharp(buf).ensureAlpha().png({ compressionLevel: 9, palette: true, quality: 100 }).toBuffer();
    const [row] = await this.db.insert(generatedPieces).values({ userId, slot, label: cleanText(label).slice(0, 40), bytes: clean.length }).returning();
    const path = this.filePath(userId, row.id);
    await mkdir(dirname(path), { recursive: true });
    const tmp = `${path}.${randomToken(6)}.tmp`;
    await writeFile(tmp, clean, { mode: 0o640 });
    await rename(tmp, path);
    return { id: row.id, slot, label: row.label, createdAt: row.createdAt.toISOString() };
  }

  async owner(id: string): Promise<string | null> {
    const [row] = await this.db.select({ userId: generatedPieces.userId }).from(generatedPieces).where(eq(generatedPieces.id, id));
    return row?.userId ?? null;
  }

  /** Borra la pieza y la quita de las plantillas de su dueño que la llevaban. */
  async remove(userId: string, id: string): Promise<void> {
    const [row] = await this.db.delete(generatedPieces).where(and(eq(generatedPieces.id, id), eq(generatedPieces.userId, userId))).returning({ id: generatedPieces.id });
    if (!row) throw notFound('Pieza no encontrada');
    await rm(this.filePath(userId, id), { force: true });
    const templates = await this.db.select({ id: characterTemplates.id, data: characterTemplates.data }).from(characterTemplates).where(eq(characterTemplates.userId, userId));
    for (const t of templates as { id: string; data: Character }[]) {
      const decals = t.data.look?.decals;
      if (!decals?.some((d) => d.id === id)) continue;
      const data: Character = { ...t.data, look: { ...t.data.look, decals: decals.filter((d) => d.id !== id) } };
      await this.db.update(characterTemplates).set({ data }).where(eq(characterTemplates.id, t.id));
    }
  }

  /** Las piezas que no son de este usuario (o ya no existen). */
  async notOwned(userId: string, ids: string[]): Promise<string[]> {
    if (!ids.length) return [];
    const rows = await this.db.select({ id: generatedPieces.id }).from(generatedPieces).where(and(inArray(generatedPieces.id, ids), eq(generatedPieces.userId, userId)));
    const mine = new Set(rows.map((r: { id: string }) => r.id));
    return ids.filter((x) => !mine.has(x));
  }
}
