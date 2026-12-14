CREATE TABLE `caregiver_payout_accounts` (
	`caregiver_id` varchar(36) NOT NULL,
	`bank_name` varchar(120) NOT NULL,
	`branch` varchar(120),
	`account_name` varchar(200) NOT NULL,
	`account_number` varchar(40) NOT NULL,
	`updated_by_user_id` varchar(36),
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `caregiver_payout_accounts_caregiver_id` PRIMARY KEY(`caregiver_id`)
);
