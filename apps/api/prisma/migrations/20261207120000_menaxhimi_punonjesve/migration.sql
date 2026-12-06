-- AlterTable
ALTER TABLE `Staff` ADD COLUMN `createdById` CHAR(36) NULL,
    ADD COLUMN `lastLoginAt` DATETIME(3) NULL,
    ADD COLUMN `mustChangePassword` BOOLEAN NOT NULL DEFAULT false;

