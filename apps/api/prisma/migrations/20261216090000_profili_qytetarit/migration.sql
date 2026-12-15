-- Ndryshimi i email-it nga profili, me kod konfirmimi
ALTER TABLE `Citizen` ADD COLUMN `pendingEmail` VARCHAR(191) NULL;
ALTER TABLE `EmailCode` MODIFY `purpose` ENUM('REGJISTRIM', 'RIKUPERIM_FJALEKALIMI', 'NDRYSHIM_EMAILI') NOT NULL;

-- Afati normal i kërkesave biografike: 15 ditë pune
UPDATE `FeeConfig` SET `deadlineWorkDays` = 15 WHERE `serviceType` = 'BIOGRAFIKE' AND `priority` = 'NORMAL' AND `deadlineWorkDays` = 23;
