CREATE TABLE "playtime_baselines" (
	"user_id" uuid NOT NULL,
	"appid" integer NOT NULL,
	"year" integer NOT NULL,
	"minutes" integer NOT NULL,
	"captured_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "playtime_baselines_user_id_year_appid_pk" PRIMARY KEY("user_id","year","appid")
);
--> statement-breakpoint
ALTER TABLE "playtime_baselines" ADD CONSTRAINT "playtime_baselines_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "playtime_baselines" ADD CONSTRAINT "playtime_baselines_appid_games_appid_fk" FOREIGN KEY ("appid") REFERENCES "public"."games"("appid") ON DELETE cascade ON UPDATE no action;