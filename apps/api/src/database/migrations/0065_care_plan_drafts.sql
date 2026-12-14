CREATE TABLE `care_plan_drafts` (
	`id` varchar(36) NOT NULL,
	`care_request_id` varchar(36) NOT NULL,
	`patient_id` varchar(36) NOT NULL,
	`context` json NOT NULL,
	`answers` json NOT NULL,
	`activities` json NOT NULL,
	`notes` text,
	`ai` enum('USED','OFF','FAILED','NOT_NEEDED') NOT NULL DEFAULT 'NOT_NEEDED',
	`staff_edited_at` datetime,
	`staff_edited_by_user_id` varchar(36),
	`used_for_booking_id` varchar(36),
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `care_plan_drafts_id` PRIMARY KEY(`id`),
	CONSTRAINT `care_plan_drafts_request_idx` UNIQUE(`care_request_id`)
);
--> statement-breakpoint
CREATE TABLE `care_plan_rules` (
	`id` varchar(36) NOT NULL,
	`key` varchar(40),
	`sort_order` int NOT NULL DEFAULT 0,
	`active` boolean NOT NULL DEFAULT true,
	`trigger_skill_ids` json NOT NULL,
	`trigger_keywords` json NOT NULL,
	`care_types` json NOT NULL,
	`ask` enum('NONE','TIMES','SLOT') NOT NULL DEFAULT 'NONE',
	`activity` json NOT NULL,
	`deleted_at` datetime,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `care_plan_rules_id` PRIMARY KEY(`id`),
	CONSTRAINT `care_plan_rules_key_idx` UNIQUE(`key`)
);
--> statement-breakpoint
ALTER TABLE `ai_settings` ADD `care_plan_drafts_enabled` boolean DEFAULT true NOT NULL;--> statement-breakpoint
CREATE INDEX `care_plan_drafts_patient_idx` ON `care_plan_drafts` (`patient_id`);