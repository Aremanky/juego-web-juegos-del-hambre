-- 0.13: se quita el juego antiguo. Los logros antiguos se borran (los nuevos llevan su episodio).
DELETE FROM "user_achievements" WHERE "episode_id" IS NULL;--> statement-breakpoint
ALTER TABLE "user_achievements" DROP CONSTRAINT IF EXISTS "user_achievements_match_id_matches_id_fk";--> statement-breakpoint
ALTER TABLE "user_achievements" DROP COLUMN "match_id";--> statement-breakpoint
ALTER TABLE "room_participants" DROP COLUMN "bot";--> statement-breakpoint
DROP TABLE "generated_pieces" CASCADE;--> statement-breakpoint
DROP TABLE "match_events" CASCADE;--> statement-breakpoint
DROP TABLE "match_feedback" CASCADE;--> statement-breakpoint
DROP TABLE "match_participants" CASCADE;--> statement-breakpoint
DROP TABLE "matches" CASCADE;
