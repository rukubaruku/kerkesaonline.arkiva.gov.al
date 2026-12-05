-- Ekzekutohet në serverin e databazës, brenda kontejnerit MySQL:
--   podman exec -i mysql mysql -uroot -p < mysql-setup.sql
-- Zëvendësoni FJALEKALIMI_I_FORTE para ekzekutimit.

CREATE DATABASE IF NOT EXISTS arkiva_online
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

-- '%' sepse me Podman (rootless) MySQL shpesh nuk e sheh IP-në reale të klientit.
-- Aksesi kufizohet te firewall-i: porta 3306 hapet vetëm për serverin e aplikacioneve.
CREATE USER IF NOT EXISTS 'arkiva'@'%' IDENTIFIED BY 'FJALEKALIMI_I_FORTE';

-- Të drejta vetëm mbi këtë databazë. CREATE/ALTER/DROP/INDEX/REFERENCES duhen për migrimet.
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES
  ON arkiva_online.* TO 'arkiva'@'%';

FLUSH PRIVILEGES;
