DROP INDEX `_global_site__status_idx`;--> statement-breakpoint
CREATE INDEX `_global_site__status_created_idx` ON `_global_site` (`_status`,`createdAt`,`id`);--> statement-breakpoint
DROP INDEX `kitchen-sink__status_idx`;--> statement-breakpoint
CREATE INDEX `kitchen-sink__status_created_idx` ON `kitchen-sink` (`_status`,`createdAt`,`id`);--> statement-breakpoint
DROP INDEX `pages__status_idx`;--> statement-breakpoint
CREATE INDEX `pages__status_created_idx` ON `pages` (`_status`,`createdAt`,`id`);--> statement-breakpoint
DROP INDEX `posts__status_idx`;--> statement-breakpoint
CREATE INDEX `posts__status_created_idx` ON `posts` (`_status`,`createdAt`,`id`);--> statement-breakpoint
DROP INDEX `projects__status_idx`;--> statement-breakpoint
CREATE INDEX `projects__status_created_idx` ON `projects` (`_status`,`createdAt`,`id`);--> statement-breakpoint
DROP INDEX `services__status_idx`;--> statement-breakpoint
CREATE INDEX `services__status_created_idx` ON `services` (`_status`,`createdAt`,`id`);