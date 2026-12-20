CREATE TABLE `email_messages` (
	`id` varchar(36) NOT NULL,
	`direction` enum('IN','OUT') NOT NULL,
	`message_id` varchar(500),
	`in_reply_to` varchar(500),
	`references_header` text,
	`from_name` varchar(255),
	`from_address` varchar(320),
	`reply_to` varchar(320),
	`to_addresses` json NOT NULL,
	`cc_addresses` json NOT NULL,
	`subject` varchar(1000) NOT NULL DEFAULT '',
	`text_body` mediumtext,
	`html_body` mediumtext,
	`snippet` varchar(300) NOT NULL DEFAULT '',
	`date` datetime NOT NULL,
	`is_read` boolean NOT NULL DEFAULT false,
	`archived` boolean NOT NULL DEFAULT false,
	`attachments` json NOT NULL,
	`imap_uid_validity` varchar(32),
	`imap_uid` int unsigned,
	`sent_by_user_id` varchar(36),
	`replied_at` datetime,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `email_messages_id` PRIMARY KEY(`id`),
	CONSTRAINT `email_messages_imap_uid` UNIQUE(`imap_uid_validity`,`imap_uid`)
);
--> statement-breakpoint
ALTER TABLE `email_settings` ADD `inbox_enabled` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `email_settings` ADD `imap_host` varchar(255);--> statement-breakpoint
ALTER TABLE `email_settings` ADD `imap_port` int DEFAULT 993 NOT NULL;--> statement-breakpoint
ALTER TABLE `email_settings` ADD `imap_secure` boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `email_settings` ADD `imap_username` varchar(255);--> statement-breakpoint
ALTER TABLE `email_settings` ADD `imap_password_encrypted` text;--> statement-breakpoint
ALTER TABLE `email_settings` ADD `inbox_uid_validity` varchar(32);--> statement-breakpoint
ALTER TABLE `email_settings` ADD `inbox_last_uid` int unsigned DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `email_settings` ADD `inbox_last_sync_at` datetime;--> statement-breakpoint
ALTER TABLE `email_settings` ADD `inbox_last_error` varchar(500);--> statement-breakpoint
CREATE INDEX `email_messages_list_idx` ON `email_messages` (`direction`,`archived`,`date`);--> statement-breakpoint
CREATE INDEX `email_messages_unread_idx` ON `email_messages` (`direction`,`is_read`);--> statement-breakpoint
CREATE INDEX `email_messages_message_id_idx` ON `email_messages` (`message_id`);