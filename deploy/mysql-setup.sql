-- Databaza dhe përdoruesi i Kërkesave Online.
-- Ekzekutohet në serverin e databazës:  podman exec -it mysql mysql -uroot -p
-- Zëvendësoni FJALEKALIMI (vetëm shkronja dhe shifra, p.sh. nga: openssl rand -hex 24).
--
-- Host-i '10.89.%.%' është rrjeti i Podman: MySQL i sheh të gjitha lidhjet sikur vijnë prej tij.

CREATE DATABASE IF NOT EXISTS kerkesa_online CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Përdorues i veçantë, me të drejta vetëm mbi këtë databazë.
-- CREATE/ALTER/DROP/INDEX/REFERENCES duhen për migrimet.
CREATE USER IF NOT EXISTS 'kerkesaonline'@'10.89.%.%' IDENTIFIED BY 'FJALEKALIMI';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES
  ON kerkesa_online.* TO 'kerkesaonline'@'10.89.%.%';
FLUSH PRIVILEGES;

-- Kontrolli: duhet të shfaqet vetëm kerkesa_online
SHOW GRANTS FOR 'kerkesaonline'@'10.89.%.%';
