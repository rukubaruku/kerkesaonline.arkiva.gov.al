-- Databaza e Kërkesave Online, me përdoruesin ekzistues arkiva_katalogu.
-- Ekzekutohet në serverin e databazës:  podman exec -it mysql mysql -uroot -p
--
-- 1) Shikoni nga cilat host-e lejohet përdoruesi (zakonisht '%'):
SELECT user, host FROM mysql.user WHERE user = 'arkiva_katalogu';

-- 2) Krijoni databazën:
CREATE DATABASE IF NOT EXISTS kerkesa_online CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- 3) Jepni të drejta vetëm mbi këtë databazë. Zëvendësoni % me host-in nga hapi 1
--    (nëse ka disa rreshta, përsëriteni për secilin). CREATE/ALTER/DROP/INDEX/REFERENCES duhen për migrimet.
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES
  ON kerkesa_online.* TO 'arkiva_katalogu'@'%';
FLUSH PRIVILEGES;

-- 4) Kontrolli: duhet të shfaqet rreshti për kerkesa_online
SHOW GRANTS FOR 'arkiva_katalogu'@'%';
