-- Rrjedha e re: përgjegjësi trajton kërkesën, Informacioni dërgon përgjigjen; ankimi i qytetarit
-- AlterTable
ALTER TABLE `Request` ADD COLUMN `appealForwarded` BOOLEAN NOT NULL DEFAULT false,
    MODIFY `status` ENUM('DRAFT', 'PRET_PAGESEN', 'NE_VERIFIKIM', 'PER_PLOTESIM', 'REFUZUAR', 'PRANUAR', 'NE_SHQYRTIM', 'NE_MIRATIM', 'PERGJIGJE_GATI', 'PRET_FOTOKOPJET', 'PER_DERGIM', 'PERFUNDUAR', 'RISHIKIM') NOT NULL DEFAULT 'DRAFT';

-- AlterTable
ALTER TABLE `StatusHistory` MODIFY `fromStatus` ENUM('DRAFT', 'PRET_PAGESEN', 'NE_VERIFIKIM', 'PER_PLOTESIM', 'REFUZUAR', 'PRANUAR', 'NE_SHQYRTIM', 'NE_MIRATIM', 'PERGJIGJE_GATI', 'PRET_FOTOKOPJET', 'PER_DERGIM', 'PERFUNDUAR', 'RISHIKIM') NULL,
    MODIFY `toStatus` ENUM('DRAFT', 'PRET_PAGESEN', 'NE_VERIFIKIM', 'PER_PLOTESIM', 'REFUZUAR', 'PRANUAR', 'NE_SHQYRTIM', 'NE_MIRATIM', 'PERGJIGJE_GATI', 'PRET_FOTOKOPJET', 'PER_DERGIM', 'PERFUNDUAR', 'RISHIKIM') NOT NULL;

-- CreateTable
CREATE TABLE `Appeal` (
    `id` CHAR(36) NOT NULL,
    `requestId` CHAR(36) NOT NULL,
    `responseVersion` INTEGER NOT NULL,
    `reason` TEXT NOT NULL,
    `status` ENUM('HAPUR', 'REFUZUAR', 'PRANUAR') NOT NULL DEFAULT 'HAPUR',
    `forwardedAt` DATETIME(3) NULL,
    `decidedById` CHAR(36) NULL,
    `decidedAt` DATETIME(3) NULL,
    `decisionNote` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `Appeal_requestId_responseVersion_key`(`requestId`, `responseVersion`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Appeal` ADD CONSTRAINT `Appeal_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `Request`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Appeal` ADD CONSTRAINT `Appeal_decidedById_fkey` FOREIGN KEY (`decidedById`) REFERENCES `Staff`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;


-- Kërkesat në punë sipas rrjedhës së vjetër kalojnë në hapat e rinj:
-- përgjigjja e ngarkuar (në miratim) ose fletët e paguara/pa fletë: te Informacioni për dërgim
UPDATE `Request` SET `status` = 'PER_DERGIM' WHERE `status` = 'NE_MIRATIM';
UPDATE `Request` r SET r.`status` = 'PER_DERGIM'
  WHERE r.`status` = 'NE_SHQYRTIM'
    AND (r.`pagesFound` = 0 OR EXISTS (SELECT 1 FROM `Invoice` i WHERE i.`requestId` = r.`id` AND i.`type` = 'FOTOKOPJE' AND i.`status` = 'E_KONFIRMUAR'));
-- të tjerat: te përgjegjësi i Sektorit
UPDATE `Request` SET `status` = 'PRANUAR' WHERE `status` = 'NE_SHQYRTIM';
