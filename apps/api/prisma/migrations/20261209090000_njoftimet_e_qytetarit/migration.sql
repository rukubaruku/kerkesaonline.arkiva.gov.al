-- Njoftimet në llogarinë e qytetarit; RetentionPolicy merr edhe llojin KARTE_IDENTITETI (mungonte te migrimi i kartës)
-- AlterTable
ALTER TABLE `RetentionPolicy` DROP PRIMARY KEY,
    MODIFY `documentType` ENUM('KARTE_ID_PARA', 'KARTE_ID_MBRAPA', 'KARTE_IDENTITETI', 'TRUNG_FAMILJAR', 'AKT_TRASHEGIMIE', 'KONTRATE', 'VENDIM_GJYKATE', 'AKT_INSTITUCIONI', 'PROKURE', 'NDRYSHIM_GJENERALITETESH', 'MANDAT_PAGESE', 'FLETE_SHTESE', 'SHKRESE_PERCJELLESE', 'MATERIAL_PERGJIGJE') NOT NULL,
    ADD PRIMARY KEY (`documentType`);

-- CreateTable
CREATE TABLE `CitizenNotification` (
    `id` CHAR(36) NOT NULL,
    `citizenId` CHAR(36) NOT NULL,
    `requestId` CHAR(36) NULL,
    `text` TEXT NOT NULL,
    `readAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `CitizenNotification_citizenId_readAt_idx`(`citizenId`, `readAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `CitizenNotification` ADD CONSTRAINT `CitizenNotification_citizenId_fkey` FOREIGN KEY (`citizenId`) REFERENCES `Citizen`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CitizenNotification` ADD CONSTRAINT `CitizenNotification_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `Request`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

