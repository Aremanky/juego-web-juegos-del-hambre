CREATE TABLE "episode_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"episode_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"favorite" text DEFAULT '' NOT NULL,
	"bored" text NOT NULL,
	"understood" text NOT NULL,
	"duration" text NOT NULL,
	"again" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "episode_players" (
	"episode_id" uuid NOT NULL,
	"idx" smallint NOT NULL,
	"participant_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"user_id" uuid,
	"card" jsonb NOT NULL,
	"place" smallint NOT NULL,
	"kills" smallint NOT NULL,
	"cause" text,
	"killer_idx" smallint,
	"survived_ms" integer NOT NULL,
	"stats" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "episodes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"room_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"seed" bigint NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone DEFAULT now() NOT NULL,
	"duration_ms" integer NOT NULL,
	"players" smallint NOT NULL,
	"winner_name" text
);
--> statement-breakpoint
ALTER TABLE "user_achievements" ADD COLUMN "episode_id" uuid;--> statement-breakpoint
ALTER TABLE "episode_feedback" ADD CONSTRAINT "episode_feedback_episode_id_episodes_id_fk" FOREIGN KEY ("episode_id") REFERENCES "public"."episodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "episode_feedback" ADD CONSTRAINT "episode_feedback_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "episode_players" ADD CONSTRAINT "episode_players_episode_id_episodes_id_fk" FOREIGN KEY ("episode_id") REFERENCES "public"."episodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "episode_players" ADD CONSTRAINT "episode_players_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "episodes" ADD CONSTRAINT "episodes_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "episode_feedback_uq" ON "episode_feedback" USING btree ("episode_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "episode_players_pk" ON "episode_players" USING btree ("episode_id","idx");--> statement-breakpoint
CREATE INDEX "episode_players_user_idx" ON "episode_players" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "episodes_room_idx" ON "episodes" USING btree ("room_id");--> statement-breakpoint
CREATE INDEX "episodes_ended_idx" ON "episodes" USING btree ("ended_at");--> statement-breakpoint
ALTER TABLE "user_achievements" ADD CONSTRAINT "user_achievements_episode_id_episodes_id_fk" FOREIGN KEY ("episode_id") REFERENCES "public"."episodes"("id") ON DELETE set null ON UPDATE no action;