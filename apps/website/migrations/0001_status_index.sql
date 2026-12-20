DROP INDEX `pages__status_idx`;--> statement-breakpoint
CREATE INDEX `pages__status_created_idx` ON `pages` (`_status`,`createdAt`,`id`);--> statement-breakpoint
DROP INDEX `posts__status_idx`;--> statement-breakpoint
CREATE INDEX `posts__status_created_idx` ON `posts` (`_status`,`createdAt`,`id`);