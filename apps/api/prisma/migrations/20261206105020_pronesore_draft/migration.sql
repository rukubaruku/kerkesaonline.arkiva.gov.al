-- AlterTable
ALTER TABLE `PropertyDetails` ADD COLUMN `previousAnswered` BOOLEAN NOT NULL DEFAULT false,
    MODIFY `county` VARCHAR(191) NULL,
    MODIFY `cityQuarter` VARCHAR(191) NULL,
    MODIFY `period` ENUM('PARA_1912', 'NGA_1912_DERI_1945', 'PAS_1945') NULL;
