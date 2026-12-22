-- ASHV ndahet në katër institucione (Tiranë, Fier, Lezhë, Elbasan); shtohet roli Përgjegjësi i sektorit (vetëm në JSON te Staff.roles)
-- Specialistët dhe caktimet ekzistuese të ASHV kalojnë te ASHV Tiranë; superadmini e ndryshon institucionin e specialistit te Punonjësit

ALTER TABLE `Staff` MODIFY `institution` ENUM('AQSH', 'ASHV', 'ASHV_TIRANE', 'ASHV_FIER', 'ASHV_LEZHE', 'ASHV_ELBASAN', 'FA', 'MB') NULL;
ALTER TABLE `Assignment` MODIFY `institution` ENUM('AQSH', 'ASHV', 'ASHV_TIRANE', 'ASHV_FIER', 'ASHV_LEZHE', 'ASHV_ELBASAN', 'FA', 'MB') NOT NULL;

UPDATE `Staff` SET `institution` = 'ASHV_TIRANE' WHERE `institution` = 'ASHV';
UPDATE `Assignment` SET `institution` = 'ASHV_TIRANE' WHERE `institution` = 'ASHV';

ALTER TABLE `Staff` MODIFY `institution` ENUM('AQSH', 'ASHV_TIRANE', 'ASHV_FIER', 'ASHV_LEZHE', 'ASHV_ELBASAN', 'FA', 'MB') NULL;
ALTER TABLE `Assignment` MODIFY `institution` ENUM('AQSH', 'ASHV_TIRANE', 'ASHV_FIER', 'ASHV_LEZHE', 'ASHV_ELBASAN', 'FA', 'MB') NOT NULL;
