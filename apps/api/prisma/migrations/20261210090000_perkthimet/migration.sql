-- Përkthimet në anglisht të ndërfaqes (menuja "Përkthime" e superadminit)
-- CreateTable
CREATE TABLE `Translation` (
    `id` CHAR(40) NOT NULL,
    `source` TEXT NOT NULL,
    `en` TEXT NOT NULL,
    `updatedById` CHAR(36) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
