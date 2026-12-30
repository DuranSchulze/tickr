CREATE TABLE "leaderboard_member_daily" (
	"workspace_id" varchar(30) NOT NULL,
	"workspace_member_id" varchar(30) NOT NULL,
	"local_date" date NOT NULL,
	"tracked_seconds" integer DEFAULT 0 NOT NULL,
	"manual_seconds" integer DEFAULT 0 NOT NULL,
	"timer_seconds" integer DEFAULT 0 NOT NULL,
	"entry_count" integer DEFAULT 0 NOT NULL,
	"last_completed_at" timestamp with time zone,
	"last_ended_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "leaderboard_member_daily_workspace_id_workspace_member_id_local_date_pk" PRIMARY KEY("workspace_id","workspace_member_id","local_date")
);
--> statement-breakpoint
CREATE TABLE "pending_leaderboard_rollups" (
	"workspace_id" varchar(30) NOT NULL,
	"workspace_member_id" varchar(30) NOT NULL,
	"local_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pending_leaderboard_rollups_workspace_id_workspace_member_id_local_date_pk" PRIMARY KEY("workspace_id","workspace_member_id","local_date")
);
--> statement-breakpoint
ALTER TABLE "leaderboard_member_daily" ADD CONSTRAINT "leaderboard_member_daily_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leaderboard_member_daily" ADD CONSTRAINT "leaderboard_member_daily_workspace_member_id_workspace_members_id_fk" FOREIGN KEY ("workspace_member_id") REFERENCES "public"."workspace_members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pending_leaderboard_rollups" ADD CONSTRAINT "pending_leaderboard_rollups_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pending_leaderboard_rollups" ADD CONSTRAINT "pending_leaderboard_rollups_workspace_member_id_workspace_members_id_fk" FOREIGN KEY ("workspace_member_id") REFERENCES "public"."workspace_members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "leaderboard_member_daily_workspace_date_idx" ON "leaderboard_member_daily" USING btree ("workspace_id","local_date");--> statement-breakpoint
CREATE INDEX "pending_leaderboard_rollups_created_idx" ON "pending_leaderboard_rollups" USING btree ("created_at");