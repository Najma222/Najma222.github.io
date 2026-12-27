-- Starfall Lantern Garden CMS: MySQL 8 schema (single owner).
-- Applied by server/migrate.js (on server start and with `npm run db:migrate`);
-- each file runs once and is recorded in schema_migrations.
--
-- Security model (enforced by the Node server, server/api.js, on every request):
--   * visitors (no session) can only call GET /api/public/portfolio, which reads
--     rows with published = 1 and the 'published' stage of site_content
--   * every other read and every write needs the owner's session cookie + CSRF token
--   * the database user is only ever used by the server; its password lives in the
--     server's environment (Railway variables), never in the browser or in Git
--   * image files are stored on a persistent volume (UPLOAD_DIR), not in MySQL;
--     their paths and metadata are in `media` / `project_images`

-- The owner (one row in practice). No public sign-up exists: the first owner is
-- created once with `npm run admin:create` or the one-time setup token.
CREATE TABLE admin_users (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  email          VARCHAR(254) NOT NULL,
  password_hash  VARCHAR(255) NOT NULL,           -- argon2id, PHC string
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  last_login_at  DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_admin_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Server-side sessions. The cookie holds a random token; only its SHA-256 is stored.
CREATE TABLE admin_sessions (
  id            CHAR(64) NOT NULL,                 -- sha256(token), hex
  user_id       INT UNSIGNED NOT NULL,
  csrf_token    CHAR(64) NOT NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at    DATETIME NOT NULL,
  ip            VARCHAR(64) NULL,
  user_agent    VARCHAR(255) NULL,
  PRIMARY KEY (id),
  KEY ix_sessions_user (user_id),
  KEY ix_sessions_expires (expires_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES admin_users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Sign-in attempts: rate limiting (per IP and per email) and a small audit trail.
CREATE TABLE login_attempts (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  ip            VARCHAR(64) NOT NULL,
  email         VARCHAR(254) NOT NULL,
  success       TINYINT(1) NOT NULL DEFAULT 0,
  attempted_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_attempts_ip (ip, attempted_at),
  KEY ix_attempts_email (email, attempted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Projects (the garden's lanterns and the website's work section).
CREATE TABLE projects (
  id                INT UNSIGNED NOT NULL AUTO_INCREMENT,
  slug              VARCHAR(61) NOT NULL,
  title             VARCHAR(120) NOT NULL,
  tagline           VARCHAR(200) NULL,
  description       TEXT NULL,                     -- up to 4000 characters (server-checked)
  long_description  MEDIUMTEXT NULL,               -- up to 12000 characters
  category          VARCHAR(60) NULL,
  tech              JSON NOT NULL DEFAULT (JSON_ARRAY()),   -- ["Python", ...]
  tier              ENUM('flagship','supporting','experiment') NOT NULL DEFAULT 'supporting',
  status            ENUM('live','repo-only','in-progress','planned') NOT NULL DEFAULT 'repo-only',
  color             ENUM('gold','cyan','violet') NOT NULL DEFAULT 'gold',
  repo_url          VARCHAR(500) NULL,
  demo_url          VARCHAR(500) NULL,
  image_url         VARCHAR(500) NULL,             -- cover: /uploads/... or https://...
  note              VARCHAR(200) NULL,
  links             JSON NOT NULL DEFAULT (JSON_ARRAY()),   -- [{"label": "...", "url": "https://..."}]
  featured          TINYINT(1) NOT NULL DEFAULT 0,
  started_on        DATE NULL,
  ended_on          DATE NULL,
  sort_order        INT NOT NULL DEFAULT 0,
  published         TINYINT(1) NOT NULL DEFAULT 0,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_projects_slug (slug),
  KEY ix_projects_public (published, sort_order),
  CONSTRAINT ck_projects_slug CHECK (REGEXP_LIKE(slug, '^[a-z0-9][a-z0-9-]{0,60}$', 'c')),
  CONSTRAINT ck_projects_dates CHECK (ended_on IS NULL OR started_on IS NULL OR ended_on >= started_on),
  CONSTRAINT ck_projects_tech CHECK (JSON_TYPE(tech) = 'ARRAY'),
  CONSTRAINT ck_projects_links CHECK (JSON_TYPE(links) = 'ARRAY')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- A project's gallery, in order.
CREATE TABLE project_images (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  project_id  INT UNSIGNED NOT NULL,
  url         VARCHAR(500) NOT NULL,
  alt         VARCHAR(200) NULL,
  sort_order  INT NOT NULL DEFAULT 0,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_images_project (project_id, sort_order),
  CONSTRAINT fk_images_project FOREIGN KEY (project_id) REFERENCES projects (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE skills (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name        VARCHAR(60) NOT NULL,
  category    VARCHAR(60) NULL,
  featured    TINYINT(1) NOT NULL DEFAULT 0,
  sort_order  INT NOT NULL DEFAULT 0,
  published   TINYINT(1) NOT NULL DEFAULT 1,       -- "Shown"
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_skills_public (published, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE experience (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  role         VARCHAR(100) NOT NULL,
  org          VARCHAR(100) NULL,
  period       VARCHAR(60) NULL,
  description  TEXT NULL,
  sort_order   INT NOT NULL DEFAULT 0,
  published    TINYINT(1) NOT NULL DEFAULT 1,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_experience_public (published, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE education (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  degree       VARCHAR(120) NOT NULL,
  school       VARCHAR(120) NULL,
  period       VARCHAR(60) NULL,
  description  TEXT NULL,
  sort_order   INT NOT NULL DEFAULT 0,
  published    TINYINT(1) NOT NULL DEFAULT 1,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_education_public (published, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE social_links (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  label       VARCHAR(40) NOT NULL,
  url         VARCHAR(500) NOT NULL,               -- https:// or mailto:
  sort_order  INT NOT NULL DEFAULT 0,
  published   TINYINT(1) NOT NULL DEFAULT 1,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_social_public (published, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Content documents with a draft and a published copy each:
--   profile = About (name, intro, biography, photo, ...)
--   contact = email, contact message, button
--   site    = website text and settings (hero, navigation labels, section titles,
--             footer, SEO title / description, social image, favicon)
-- Publishing copies the draft into the 'published' row; visitors only get that one.
CREATE TABLE site_content (
  content_key  ENUM('profile','contact','site') NOT NULL,
  stage        ENUM('draft','published') NOT NULL,
  data         JSON NOT NULL,
  updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (content_key, stage),
  CONSTRAINT ck_content_object CHECK (JSON_TYPE(data) = 'OBJECT')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Server-side settings and bookkeeping (e.g. when the live site was last rebuilt).
-- Never exposed publicly.
CREATE TABLE site_settings (
  setting_key  VARCHAR(64) NOT NULL,
  value        JSON NOT NULL,
  updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (setting_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Uploaded files (stored on the persistent volume, UPLOAD_DIR): metadata only.
CREATE TABLE media (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  path           VARCHAR(255) NOT NULL,            -- relative to UPLOAD_DIR, served at /uploads/<path>
  mime           VARCHAR(40) NOT NULL,
  bytes          INT UNSIGNED NOT NULL,
  original_name  VARCHAR(255) NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_media_path (path)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
