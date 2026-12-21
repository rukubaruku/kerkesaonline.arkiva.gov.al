-- Rrjedha me specialistë (AQSH, ASHV, FA, MB) dhe Nënshkrues; hiqen rolet Sektori dhe Përgjegjës i Sektorit
-- AlterTable
ALTER TABLE `Document` ADD COLUMN `assignmentId` CHAR(36) NULL,
    MODIFY `type` ENUM('KARTE_ID_PARA', 'KARTE_ID_MBRAPA', 'KARTE_ID_SELFIE', 'KARTE_IDENTITETI', 'TRUNG_FAMILJAR', 'AKT_TRASHEGIMIE', 'CERTIFIKATE', 'DOKUMENT_ZYRTAR', 'KONTRATE', 'VENDIM_GJYKATE', 'AKT_INSTITUCIONI', 'PROKURE', 'NDRYSHIM_GJENERALITETESH', 'MANDAT_PAGESE', 'FLETE_SHTESE', 'SHKRESE_PERCJELLESE', 'MATERIAL_PERGJIGJE', 'PERGJIGJE_SPECIALISTI') NOT NULL;

-- AlterTable
ALTER TABLE `RetentionPolicy` DROP PRIMARY KEY,
    MODIFY `documentType` ENUM('KARTE_ID_PARA', 'KARTE_ID_MBRAPA', 'KARTE_ID_SELFIE', 'KARTE_IDENTITETI', 'TRUNG_FAMILJAR', 'AKT_TRASHEGIMIE', 'CERTIFIKATE', 'DOKUMENT_ZYRTAR', 'KONTRATE', 'VENDIM_GJYKATE', 'AKT_INSTITUCIONI', 'PROKURE', 'NDRYSHIM_GJENERALITETESH', 'MANDAT_PAGESE', 'FLETE_SHTESE', 'SHKRESE_PERCJELLESE', 'MATERIAL_PERGJIGJE', 'PERGJIGJE_SPECIALISTI') NOT NULL,
    ADD PRIMARY KEY (`documentType`);

-- AlterTable
ALTER TABLE `Staff` ADD COLUMN `institution` ENUM('AQSH', 'ASHV', 'FA', 'MB') NULL;

-- CreateTable
CREATE TABLE `Assignment` (
    `id` CHAR(36) NOT NULL,
    `requestId` CHAR(36) NOT NULL,
    `institution` ENUM('AQSH', 'ASHV', 'FA', 'MB') NOT NULL,
    `round` INTEGER NOT NULL DEFAULT 1,
    `pages` INTEGER NULL,
    `submittedAt` DATETIME(3) NULL,
    `submittedById` CHAR(36) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Assignment_institution_submittedAt_idx`(`institution`, `submittedAt`),
    UNIQUE INDEX `Assignment_requestId_institution_round_key`(`requestId`, `institution`, `round`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Document` ADD CONSTRAINT `Document_assignmentId_fkey` FOREIGN KEY (`assignmentId`) REFERENCES `Assignment`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Assignment` ADD CONSTRAINT `Assignment_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `Request`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Assignment` ADD CONSTRAINT `Assignment_submittedById_fkey` FOREIGN KEY (`submittedById`) REFERENCES `Staff`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;


-- Hiqen rolet e vjetra; punonjësi pa asnjë rol çaktivizohet derisa superadmini t'i caktojë rolin e ri
UPDATE `Staff` s SET s.`roles` = (
  SELECT COALESCE(JSON_ARRAYAGG(j.r), JSON_ARRAY())
  FROM JSON_TABLE(s.`roles`, '$[*]' COLUMNS (r VARCHAR(20) PATH '$')) j
  WHERE j.r NOT IN ('SEKTORI', 'PERGJEGJES')
) WHERE JSON_CONTAINS(s.`roles`, '"SEKTORI"') OR JSON_CONTAINS(s.`roles`, '"PERGJEGJES"');
UPDATE `Staff` SET `active` = false WHERE JSON_LENGTH(`roles`) = 0;

-- Kërkesat në punë sipas rrjedhës së vjetër kthehen te Informacioni, që t'ua dërgojë specialistëve
UPDATE `Request` SET `status` = 'PRANUAR', `assignedSearcherId` = NULL WHERE `status` IN ('NE_SHQYRTIM', 'NE_MIRATIM', 'PERGJIGJE_GATI');

-- Numri i kartës nga regjistrimi kalon te llogaria (më parë vendosej vetëm pas verifikimit)
UPDATE `Citizen` c SET c.`idDocumentNumber` = (
  SELECT v.`typedDocumentNumber` FROM `IdVerification` v WHERE v.`citizenId` = c.`id` ORDER BY v.`createdAt` DESC LIMIT 1
) WHERE c.`idDocumentNumber` IS NULL;
