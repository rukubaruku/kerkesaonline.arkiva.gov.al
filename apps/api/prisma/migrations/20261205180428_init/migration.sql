-- CreateTable
CREATE TABLE `Citizen` (
    `id` CHAR(36) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `emailVerifiedAt` DATETIME(3) NULL,
    `passwordHash` VARCHAR(191) NOT NULL,
    `firstName` VARCHAR(191) NOT NULL,
    `fatherName` VARCHAR(191) NOT NULL,
    `lastName` VARCHAR(191) NOT NULL,
    `phone` VARCHAR(191) NOT NULL,
    `address` VARCHAR(191) NULL,
    `nid` VARCHAR(191) NULL,
    `idDocumentNumber` VARCHAR(191) NULL,
    `idExpiresOn` DATE NULL,
    `idStatus` ENUM('E_PAVERIFIKUAR', 'NE_PERPUNIM', 'E_VERIFIKUAR', 'PER_KONTROLL_MANUAL', 'REFUZUAR') NOT NULL DEFAULT 'E_PAVERIFIKUAR',
    `idVerifiedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Citizen_email_key`(`email`),
    UNIQUE INDEX `Citizen_nid_key`(`nid`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `EmailCode` (
    `id` CHAR(36) NOT NULL,
    `citizenId` CHAR(36) NOT NULL,
    `purpose` ENUM('REGJISTRIM', 'RIKUPERIM_FJALEKALIMI') NOT NULL,
    `codeHash` VARCHAR(191) NOT NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `expiresAt` DATETIME(3) NOT NULL,
    `usedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `EmailCode_citizenId_purpose_idx`(`citizenId`, `purpose`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `IdVerification` (
    `id` CHAR(36) NOT NULL,
    `citizenId` CHAR(36) NOT NULL,
    `frontDocumentId` CHAR(36) NULL,
    `backDocumentId` CHAR(36) NULL,
    `typedDocumentNumber` VARCHAR(191) NOT NULL,
    `typedNid` VARCHAR(191) NOT NULL,
    `mrzRaw` VARCHAR(100) NULL,
    `mrzDocumentNumber` VARCHAR(191) NULL,
    `mrzNid` VARCHAR(191) NULL,
    `mrzFirstName` VARCHAR(191) NULL,
    `mrzLastName` VARCHAR(191) NULL,
    `mrzBirthDate` DATE NULL,
    `mrzExpiresOn` DATE NULL,
    `checkDigitsValid` BOOLEAN NULL,
    `mismatchedFields` JSON NULL,
    `result` ENUM('PERPUTHET', 'NUK_PERPUTHET', 'NUK_LEXOHET') NULL,
    `processedAt` DATETIME(3) NULL,
    `reviewedById` CHAR(36) NULL,
    `reviewedAt` DATETIME(3) NULL,
    `approved` BOOLEAN NULL,
    `reviewNote` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `IdVerification_frontDocumentId_key`(`frontDocumentId`),
    UNIQUE INDEX `IdVerification_backDocumentId_key`(`backDocumentId`),
    INDEX `IdVerification_citizenId_idx`(`citizenId`),
    INDEX `IdVerification_result_idx`(`result`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Staff` (
    `id` CHAR(36) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `passwordHash` VARCHAR(191) NOT NULL,
    `totpSecret` VARCHAR(191) NULL,
    `firstName` VARCHAR(191) NOT NULL,
    `lastName` VARCHAR(191) NOT NULL,
    `roles` JSON NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Staff_email_key`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Request` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(191) NULL,
    `citizenId` CHAR(36) NOT NULL,
    `serviceType` ENUM('BIOGRAFIKE', 'PRONESORE') NOT NULL,
    `priority` ENUM('NORMAL', 'PERSHPEJTUAR') NOT NULL,
    `status` ENUM('DRAFT', 'PRET_PAGESEN', 'NE_VERIFIKIM', 'PER_PLOTESIM', 'REFUZUAR', 'NE_KERKIM', 'PRET_FOTOKOPJET', 'NE_NENSHKRIM', 'PERFUNDUAR', 'RISHIKIM') NOT NULL DEFAULT 'DRAFT',
    `applicantRole` ENUM('KERKUES', 'I_AUTORIZUAR') NOT NULL,
    `applicantFirstName` VARCHAR(191) NOT NULL,
    `applicantFatherName` VARCHAR(191) NOT NULL,
    `applicantLastName` VARCHAR(191) NOT NULL,
    `applicantPhone` VARCHAR(191) NULL,
    `applicantAddress` VARCHAR(191) NULL,
    `subjectFirstName` VARCHAR(191) NOT NULL,
    `subjectFatherName` VARCHAR(191) NULL,
    `subjectLastName` VARCHAR(191) NOT NULL,
    `hasNameChange` BOOLEAN NOT NULL DEFAULT false,
    `relation` ENUM('VETE_PERSONI', 'PRIND', 'GJYSH', 'STERGJYSH', 'KATRAGJYSH', 'TRASHEGIMTAR_TJETER', 'INSTITUCION') NOT NULL,
    `submittedAt` DATETIME(3) NULL,
    `paymentConfirmedAt` DATETIME(3) NULL,
    `deadlineAt` DATETIME(3) NULL,
    `completedAt` DATETIME(3) NULL,
    `reviewRequestedAt` DATETIME(3) NULL,
    `reviewReason` TEXT NULL,
    `rejectionReason` TEXT NULL,
    `assignedSearcherId` CHAR(36) NULL,
    `pagesFound` INTEGER NULL,
    `acceptedRules` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Request_code_key`(`code`),
    INDEX `Request_status_deadlineAt_idx`(`status`, `deadlineAt`),
    INDEX `Request_citizenId_idx`(`citizenId`),
    INDEX `Request_assignedSearcherId_idx`(`assignedSearcherId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `BiographicDetails` (
    `requestId` CHAR(36) NOT NULL,
    `county` VARCHAR(191) NULL,
    `cityOrVillage` VARCHAR(191) NULL,
    `personalDocs` JSON NULL,
    `personalDocsPeriod` VARCHAR(191) NULL,
    `schoolLevels` JSON NULL,
    `schoolMode` ENUM('ME_SHKEPUTJE', 'PA_SHKEPUTJE') NULL,
    `schoolName` VARCHAR(191) NULL,
    `schoolBranch` VARCHAR(191) NULL,
    `schoolPeriod` VARCHAR(191) NULL,
    `registryNumber` VARCHAR(191) NULL,
    `studyRightGrant` BOOLEAN NOT NULL DEFAULT false,
    `appointmentDismissal` BOOLEAN NOT NULL DEFAULT false,
    `appointmentDate` DATE NULL,
    `appointmentFromYear` INTEGER NULL,
    `appointmentToYear` INTEGER NULL,
    `persecution` JSON NULL,
    `persecutionPeriod` VARCHAR(191) NULL,
    `veteran` JSON NULL,
    `notes` TEXT NULL,

    PRIMARY KEY (`requestId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `WorkPeriod` (
    `id` CHAR(36) NOT NULL,
    `requestId` CHAR(36) NOT NULL,
    `institution` VARCHAR(191) NOT NULL,
    `fromYear` INTEGER NOT NULL,
    `toYear` INTEGER NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PropertyDetails` (
    `requestId` CHAR(36) NOT NULL,
    `county` VARCHAR(191) NOT NULL,
    `cityQuarter` VARCHAR(191) NOT NULL,
    `period` ENUM('PARA_1912', 'NGA_1912_DERI_1945', 'PAS_1945') NOT NULL,
    `periodFromYear` INTEGER NULL,
    `periodToYear` INTEGER NULL,
    `docTypes` JSON NULL,
    `other` TEXT NULL,
    `hadPreviousRequest` BOOLEAN NOT NULL DEFAULT false,
    `previousProtNumber` VARCHAR(191) NULL,
    `previousDate` DATE NULL,
    `previousIndications` ENUM('TE_GJITHA', 'ASNJE', 'DISA') NULL,

    PRIMARY KEY (`requestId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ArchiveIndication` (
    `id` CHAR(36) NOT NULL,
    `requestId` CHAR(36) NOT NULL,
    `fond` VARCHAR(191) NOT NULL,
    `year` VARCHAR(191) NOT NULL,
    `file` VARCHAR(191) NOT NULL,
    `sheet` VARCHAR(191) NOT NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Document` (
    `id` CHAR(36) NOT NULL,
    `type` ENUM('KARTE_ID_PARA', 'KARTE_ID_MBRAPA', 'TRUNG_FAMILJAR', 'AKT_TRASHEGIMIE', 'KONTRATE', 'VENDIM_GJYKATE', 'AKT_INSTITUCIONI', 'PROKURE', 'NDRYSHIM_GJENERALITETESH', 'MANDAT_PAGESE', 'FLETE_SHTESE', 'PERGJIGJE_DRAFT', 'PERGJIGJE_E_VULOSUR') NOT NULL,
    `storageKey` VARCHAR(191) NOT NULL,
    `originalName` VARCHAR(191) NOT NULL,
    `mimeType` VARCHAR(191) NOT NULL,
    `sizeBytes` INTEGER NOT NULL,
    `sha256` VARCHAR(191) NOT NULL,
    `scanStatus` ENUM('NE_PRITJE', 'I_PASTER', 'I_INFEKTUAR') NOT NULL DEFAULT 'NE_PRITJE',
    `citizenId` CHAR(36) NULL,
    `requestId` CHAR(36) NULL,
    `uploadedByStaffId` CHAR(36) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `deleteAfter` DATETIME(3) NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `Document_storageKey_key`(`storageKey`),
    INDEX `Document_requestId_type_idx`(`requestId`, `type`),
    INDEX `Document_deleteAfter_idx`(`deleteAfter`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Invoice` (
    `id` CHAR(36) NOT NULL,
    `requestId` CHAR(36) NOT NULL,
    `type` ENUM('TARIFE', 'FOTOKOPJE', 'DIFERENCE') NOT NULL,
    `referenceCode` VARCHAR(191) NOT NULL,
    `amountLek` INTEGER NOT NULL,
    `pages` INTEGER NULL,
    `status` ENUM('E_PAPAGUAR', 'MANDAT_I_NGARKUAR', 'E_KONFIRMUAR', 'E_REFUZUAR') NOT NULL DEFAULT 'E_PAPAGUAR',
    `issuedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `pdfDocumentId` CHAR(36) NULL,
    `paymentSlipId` CHAR(36) NULL,
    `slipUploadedAt` DATETIME(3) NULL,
    `bankName` VARCHAR(191) NULL,
    `bankTransactionNr` VARCHAR(191) NULL,
    `payerName` VARCHAR(191) NULL,
    `paidAmountLek` INTEGER NULL,
    `confirmedById` CHAR(36) NULL,
    `confirmedAt` DATETIME(3) NULL,
    `rejectionNote` TEXT NULL,
    `reconciledAt` DATETIME(3) NULL,

    UNIQUE INDEX `Invoice_referenceCode_key`(`referenceCode`),
    UNIQUE INDEX `Invoice_pdfDocumentId_key`(`pdfDocumentId`),
    UNIQUE INDEX `Invoice_paymentSlipId_key`(`paymentSlipId`),
    INDEX `Invoice_status_idx`(`status`),
    UNIQUE INDEX `Invoice_bankName_bankTransactionNr_key`(`bankName`, `bankTransactionNr`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Response` (
    `id` CHAR(36) NOT NULL,
    `requestId` CHAR(36) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `draftDocumentId` CHAR(36) NULL,
    `sealedDocumentId` CHAR(36) NULL,
    `approvedById` CHAR(36) NULL,
    `approvedAt` DATETIME(3) NULL,
    `akshiReference` VARCHAR(191) NULL,
    `sealedAt` DATETIME(3) NULL,
    `publishedAt` DATETIME(3) NULL,

    UNIQUE INDEX `Response_draftDocumentId_key`(`draftDocumentId`),
    UNIQUE INDEX `Response_sealedDocumentId_key`(`sealedDocumentId`),
    UNIQUE INDEX `Response_requestId_version_key`(`requestId`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `StatusHistory` (
    `id` CHAR(36) NOT NULL,
    `requestId` CHAR(36) NOT NULL,
    `fromStatus` ENUM('DRAFT', 'PRET_PAGESEN', 'NE_VERIFIKIM', 'PER_PLOTESIM', 'REFUZUAR', 'NE_KERKIM', 'PRET_FOTOKOPJET', 'NE_NENSHKRIM', 'PERFUNDUAR', 'RISHIKIM') NULL,
    `toStatus` ENUM('DRAFT', 'PRET_PAGESEN', 'NE_VERIFIKIM', 'PER_PLOTESIM', 'REFUZUAR', 'NE_KERKIM', 'PRET_FOTOKOPJET', 'NE_NENSHKRIM', 'PERFUNDUAR', 'RISHIKIM') NOT NULL,
    `messageToCitizen` TEXT NULL,
    `changedById` CHAR(36) NULL,
    `changedByActor` ENUM('QYTETAR', 'PUNONJES', 'SISTEM') NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `StatusHistory_requestId_createdAt_idx`(`requestId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RequestNote` (
    `id` CHAR(36) NOT NULL,
    `requestId` CHAR(36) NOT NULL,
    `staffId` CHAR(36) NOT NULL,
    `text` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Notification` (
    `id` CHAR(36) NOT NULL,
    `citizenId` CHAR(36) NOT NULL,
    `requestId` CHAR(36) NULL,
    `channel` ENUM('EMAIL', 'SMS') NOT NULL,
    `template` VARCHAR(191) NOT NULL,
    `recipient` VARCHAR(191) NOT NULL,
    `status` ENUM('NE_PRITJE', 'DERGUAR', 'DESHTOI') NOT NULL DEFAULT 'NE_PRITJE',
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `sentAt` DATETIME(3) NULL,
    `error` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Notification_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AuditLog` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `actorType` ENUM('QYTETAR', 'PUNONJES', 'SISTEM') NOT NULL,
    `actorId` CHAR(36) NULL,
    `action` VARCHAR(191) NOT NULL,
    `entityType` VARCHAR(191) NOT NULL,
    `entityId` VARCHAR(191) NOT NULL,
    `ip` VARCHAR(191) NULL,
    `metadata` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AuditLog_entityType_entityId_idx`(`entityType`, `entityId`),
    INDEX `AuditLog_actorId_createdAt_idx`(`actorId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `FeeConfig` (
    `id` CHAR(36) NOT NULL,
    `serviceType` ENUM('BIOGRAFIKE', 'PRONESORE') NOT NULL,
    `priority` ENUM('NORMAL', 'PERSHPEJTUAR') NOT NULL,
    `amountLek` INTEGER NOT NULL,
    `copyPriceLek` INTEGER NOT NULL,
    `deadlineWorkDays` INTEGER NULL,
    `deadlineHours` INTEGER NULL,
    `validFrom` DATE NOT NULL,
    `validTo` DATE NULL,

    INDEX `FeeConfig_serviceType_priority_validFrom_idx`(`serviceType`, `priority`, `validFrom`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Holiday` (
    `date` DATE NOT NULL,
    `name` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`date`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RetentionPolicy` (
    `documentType` ENUM('KARTE_ID_PARA', 'KARTE_ID_MBRAPA', 'TRUNG_FAMILJAR', 'AKT_TRASHEGIMIE', 'KONTRATE', 'VENDIM_GJYKATE', 'AKT_INSTITUCIONI', 'PROKURE', 'NDRYSHIM_GJENERALITETESH', 'MANDAT_PAGESE', 'FLETE_SHTESE', 'PERGJIGJE_DRAFT', 'PERGJIGJE_E_VULOSUR') NOT NULL,
    `retainDays` INTEGER NOT NULL,
    `startsFrom` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`documentType`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CodeSequence` (
    `prefix` VARCHAR(191) NOT NULL,
    `year` INTEGER NOT NULL,
    `last` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`prefix`, `year`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Session` (
    `sid` VARCHAR(128) NOT NULL,
    `data` TEXT NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,

    INDEX `Session_expiresAt_idx`(`expiresAt`),
    PRIMARY KEY (`sid`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `EmailCode` ADD CONSTRAINT `EmailCode_citizenId_fkey` FOREIGN KEY (`citizenId`) REFERENCES `Citizen`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `IdVerification` ADD CONSTRAINT `IdVerification_citizenId_fkey` FOREIGN KEY (`citizenId`) REFERENCES `Citizen`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `IdVerification` ADD CONSTRAINT `IdVerification_frontDocumentId_fkey` FOREIGN KEY (`frontDocumentId`) REFERENCES `Document`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `IdVerification` ADD CONSTRAINT `IdVerification_backDocumentId_fkey` FOREIGN KEY (`backDocumentId`) REFERENCES `Document`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `IdVerification` ADD CONSTRAINT `IdVerification_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `Staff`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Request` ADD CONSTRAINT `Request_citizenId_fkey` FOREIGN KEY (`citizenId`) REFERENCES `Citizen`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Request` ADD CONSTRAINT `Request_assignedSearcherId_fkey` FOREIGN KEY (`assignedSearcherId`) REFERENCES `Staff`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BiographicDetails` ADD CONSTRAINT `BiographicDetails_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `Request`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WorkPeriod` ADD CONSTRAINT `WorkPeriod_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `BiographicDetails`(`requestId`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PropertyDetails` ADD CONSTRAINT `PropertyDetails_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `Request`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ArchiveIndication` ADD CONSTRAINT `ArchiveIndication_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `PropertyDetails`(`requestId`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Document` ADD CONSTRAINT `Document_citizenId_fkey` FOREIGN KEY (`citizenId`) REFERENCES `Citizen`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Document` ADD CONSTRAINT `Document_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `Request`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Document` ADD CONSTRAINT `Document_uploadedByStaffId_fkey` FOREIGN KEY (`uploadedByStaffId`) REFERENCES `Staff`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Invoice` ADD CONSTRAINT `Invoice_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `Request`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Invoice` ADD CONSTRAINT `Invoice_pdfDocumentId_fkey` FOREIGN KEY (`pdfDocumentId`) REFERENCES `Document`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Invoice` ADD CONSTRAINT `Invoice_paymentSlipId_fkey` FOREIGN KEY (`paymentSlipId`) REFERENCES `Document`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Invoice` ADD CONSTRAINT `Invoice_confirmedById_fkey` FOREIGN KEY (`confirmedById`) REFERENCES `Staff`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Response` ADD CONSTRAINT `Response_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `Request`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Response` ADD CONSTRAINT `Response_draftDocumentId_fkey` FOREIGN KEY (`draftDocumentId`) REFERENCES `Document`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Response` ADD CONSTRAINT `Response_sealedDocumentId_fkey` FOREIGN KEY (`sealedDocumentId`) REFERENCES `Document`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Response` ADD CONSTRAINT `Response_approvedById_fkey` FOREIGN KEY (`approvedById`) REFERENCES `Staff`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StatusHistory` ADD CONSTRAINT `StatusHistory_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `Request`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StatusHistory` ADD CONSTRAINT `StatusHistory_changedById_fkey` FOREIGN KEY (`changedById`) REFERENCES `Staff`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RequestNote` ADD CONSTRAINT `RequestNote_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `Request`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RequestNote` ADD CONSTRAINT `RequestNote_staffId_fkey` FOREIGN KEY (`staffId`) REFERENCES `Staff`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Notification` ADD CONSTRAINT `Notification_citizenId_fkey` FOREIGN KEY (`citizenId`) REFERENCES `Citizen`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Notification` ADD CONSTRAINT `Notification_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `Request`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
