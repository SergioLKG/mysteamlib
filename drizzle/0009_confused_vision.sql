CREATE TABLE "playtime_days" (
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"total_minutes" integer NOT NULL,
	"captured_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "playtime_days_user_id_day_pk" PRIMARY KEY("user_id","day")
);
--> statement-breakpoint
ALTER TABLE "playtime_days" ADD CONSTRAINT "playtime_days_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;