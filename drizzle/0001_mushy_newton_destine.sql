CREATE TABLE `activity_logs` (
	`id` varchar(36) NOT NULL,
	`userId` int NOT NULL,
	`type` varchar(48) NOT NULL,
	`summary` varchar(500) NOT NULL,
	`level` enum('info','warn','error') NOT NULL DEFAULT 'info',
	`taskId` varchar(36),
	`requestId` varchar(40),
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `activity_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `connected_integrations` (
	`id` varchar(36) NOT NULL,
	`userId` int NOT NULL,
	`provider` enum('google','notion','github','vercel') NOT NULL,
	`accountLabel` varchar(255),
	`scopes` text,
	`accessTokenEnc` text NOT NULL,
	`refreshTokenEnc` text,
	`expiresAt` timestamp,
	`status` enum('active','error','revoked') NOT NULL DEFAULT 'active',
	`lastError` varchar(500),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `connected_integrations_id` PRIMARY KEY(`id`),
	CONSTRAINT `integ_user_provider_uq` UNIQUE(`userId`,`provider`)
);
--> statement-breakpoint
CREATE TABLE `conversations` (
	`id` varchar(36) NOT NULL,
	`userId` int NOT NULL,
	`title` varchar(200) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `conversations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `messages` (
	`id` varchar(36) NOT NULL,
	`conversationId` varchar(36) NOT NULL,
	`userId` int NOT NULL,
	`role` enum('user','assistant') NOT NULL,
	`content` mediumtext NOT NULL,
	`taskId` varchar(36),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `messages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `oauth_states` (
	`state` varchar(64) NOT NULL,
	`userId` int NOT NULL,
	`provider` enum('google','notion','github','vercel') NOT NULL,
	`redirectUri` varchar(500) NOT NULL,
	`expiresAt` timestamp NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `oauth_states_state` PRIMARY KEY(`state`)
);
--> statement-breakpoint
CREATE TABLE `task_steps` (
	`id` varchar(36) NOT NULL,
	`taskId` varchar(36) NOT NULL,
	`userId` int NOT NULL,
	`seq` int NOT NULL,
	`toolName` varchar(64) NOT NULL,
	`toolCallId` varchar(128) NOT NULL,
	`permission` enum('low','medium','high') NOT NULL,
	`input` json,
	`output` json,
	`status` enum('pending_approval','running','succeeded','failed','rejected','skipped') NOT NULL,
	`attempts` int NOT NULL DEFAULT 0,
	`idempotencyKey` varchar(64) NOT NULL,
	`verified` boolean NOT NULL DEFAULT false,
	`error` varchar(1000),
	`durationMs` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `task_steps_id` PRIMARY KEY(`id`),
	CONSTRAINT `step_idem_uq` UNIQUE(`idempotencyKey`)
);
--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` varchar(36) NOT NULL,
	`userId` int NOT NULL,
	`conversationId` varchar(36),
	`objective` text NOT NULL,
	`intent` varchar(32) NOT NULL,
	`plan` json,
	`status` enum('running','awaiting_approval','completed','failed','cancelled') NOT NULL DEFAULT 'running',
	`stepCount` int NOT NULL DEFAULT 0,
	`maxSteps` int NOT NULL DEFAULT 8,
	`state` json,
	`result` mediumtext,
	`error` varchar(1000),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`completedAt` timestamp,
	CONSTRAINT `tasks_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `uploaded_files` (
	`id` varchar(36) NOT NULL,
	`userId` int NOT NULL,
	`filename` varchar(255) NOT NULL,
	`mimeType` varchar(128) NOT NULL,
	`sizeBytes` int NOT NULL,
	`storageKey` varchar(512) NOT NULL,
	`extractedText` mediumtext,
	`status` enum('ready','failed') NOT NULL,
	`error` varchar(500),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `uploaded_files_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `user_memories` (
	`id` varchar(36) NOT NULL,
	`userId` int NOT NULL,
	`category` enum('preference','project','saved_info','workflow','instruction') NOT NULL,
	`content` text NOT NULL,
	`source` enum('user','assistant') NOT NULL DEFAULT 'user',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `user_memories_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `user_preferences` (
	`userId` int NOT NULL,
	`displayName` varchar(120),
	`voiceAutoSpeak` boolean NOT NULL DEFAULT true,
	`voiceRate` int NOT NULL DEFAULT 100,
	`voiceLang` varchar(16) NOT NULL DEFAULT 'en-US',
	`maxSteps` int NOT NULL DEFAULT 8,
	`requireApprovalMedium` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `user_preferences_userId` PRIMARY KEY(`userId`)
);
--> statement-breakpoint
ALTER TABLE `activity_logs` ADD CONSTRAINT `activity_logs_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `connected_integrations` ADD CONSTRAINT `connected_integrations_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `conversations` ADD CONSTRAINT `conversations_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `messages` ADD CONSTRAINT `messages_conversationId_conversations_id_fk` FOREIGN KEY (`conversationId`) REFERENCES `conversations`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `messages` ADD CONSTRAINT `messages_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `oauth_states` ADD CONSTRAINT `oauth_states_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `task_steps` ADD CONSTRAINT `task_steps_taskId_tasks_id_fk` FOREIGN KEY (`taskId`) REFERENCES `tasks`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `task_steps` ADD CONSTRAINT `task_steps_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `tasks` ADD CONSTRAINT `tasks_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `tasks` ADD CONSTRAINT `tasks_conversationId_conversations_id_fk` FOREIGN KEY (`conversationId`) REFERENCES `conversations`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `uploaded_files` ADD CONSTRAINT `uploaded_files_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `user_memories` ADD CONSTRAINT `user_memories_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `user_preferences` ADD CONSTRAINT `user_preferences_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `act_user_created_idx` ON `activity_logs` (`userId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `conv_user_updated_idx` ON `conversations` (`userId`,`updatedAt`);--> statement-breakpoint
CREATE INDEX `msg_conv_created_idx` ON `messages` (`conversationId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `oauth_user_idx` ON `oauth_states` (`userId`);--> statement-breakpoint
CREATE INDEX `step_task_seq_idx` ON `task_steps` (`taskId`,`seq`);--> statement-breakpoint
CREATE INDEX `step_user_status_idx` ON `task_steps` (`userId`,`status`);--> statement-breakpoint
CREATE INDEX `task_user_created_idx` ON `tasks` (`userId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `task_user_status_idx` ON `tasks` (`userId`,`status`);--> statement-breakpoint
CREATE INDEX `file_user_created_idx` ON `uploaded_files` (`userId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `mem_user_cat_idx` ON `user_memories` (`userId`,`category`);