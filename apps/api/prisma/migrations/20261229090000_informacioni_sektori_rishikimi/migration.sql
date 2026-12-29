-- Rolet përfundimtare: Informacioni, Sektori i Shërbimit ndaj Qytetarëve, Superadmini.
-- Përgjegjësi i sektorit bëhet Sektori; specialistët dhe nënshkruesit mbeten pa rol dhe çaktivizohen.
ALTER TABLE `Request` ADD COLUMN `sectorDownloadedAt` DATETIME(3) NULL,
    ADD COLUMN `sectorDownloadedById` CHAR(36) NULL;
ALTER TABLE `Request` ADD CONSTRAINT `Request_sectorDownloadedById_fkey` FOREIGN KEY (`sectorDownloadedById`) REFERENCES `Staff`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `Appeal` ADD COLUMN `reasons` JSON NULL,
    ADD COLUMN `outcome` VARCHAR(10) NULL;

UPDATE `Staff` s SET s.`roles` = (
  SELECT COALESCE(JSON_ARRAYAGG(CASE WHEN j.r = 'PERGJEGJES_SEKTORI' THEN 'SEKTORI' ELSE j.r END), JSON_ARRAY())
  FROM JSON_TABLE(s.`roles`, '$[*]' COLUMNS (r VARCHAR(30) PATH '$')) j
  WHERE j.r NOT IN ('SPECIALIST', 'NENSHKRUES')
) WHERE JSON_LENGTH(s.`roles`) > 0;
UPDATE `Staff` SET `active` = false WHERE JSON_LENGTH(`roles`) = 0;
UPDATE `Staff` SET `institution` = NULL;

-- Kërkesat e paguara që prisnin caktimin e specialistëve kalojnë te Sektori
UPDATE `Request` SET `status` = 'NE_SHQYRTIM' WHERE `status` = 'PRANUAR';
