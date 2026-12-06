CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(email) AND char_length(email) <= 254),
  password_hash text NOT NULL,
  display_name text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);

CREATE TABLE folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_folder_id uuid,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  position integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, id),
  CHECK (parent_folder_id IS DISTINCT FROM id),
  FOREIGN KEY (user_id, parent_folder_id) REFERENCES folders(user_id, id)
);
CREATE INDEX folders_parent_idx ON folders (user_id, parent_folder_id, position, name);
CREATE UNIQUE INDEX sibling_folder_names_idx ON folders (user_id, parent_folder_id, lower(name)) NULLS NOT DISTINCT;

CREATE TABLE lessons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  folder_id uuid,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 500),
  content jsonb NOT NULL CHECK (jsonb_typeof(content) = 'object'),
  schema_version integer NOT NULL CHECK (schema_version > 0),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_accessed_at timestamptz,
  UNIQUE (user_id, id),
  FOREIGN KEY (user_id, folder_id) REFERENCES folders(user_id, id)
);
CREATE INDEX lessons_folder_idx ON lessons (user_id, folder_id, title);
CREATE INDEX lessons_recent_idx ON lessons (user_id, last_accessed_at DESC) WHERE last_accessed_at IS NOT NULL;

CREATE TABLE lesson_revisions (
  user_id uuid NOT NULL,
  lesson_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  folder_id uuid,
  title text NOT NULL,
  description text NOT NULL,
  schema_version integer NOT NULL,
  content jsonb NOT NULL CHECK (jsonb_typeof(content) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, lesson_id, version),
  FOREIGN KEY (user_id, lesson_id) REFERENCES lessons(user_id, id) ON DELETE CASCADE
);

CREATE TABLE lesson_progress (
  user_id uuid NOT NULL,
  lesson_id uuid NOT NULL,
  completion_status text NOT NULL DEFAULT 'in_progress' CHECK (completion_status IN ('in_progress', 'completed')),
  component_state jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(component_state) = 'object'),
  assessment_results jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(assessment_results) = 'object'),
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 10000),
  last_accessed_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, lesson_id),
  FOREIGN KEY (user_id, lesson_id) REFERENCES lessons(user_id, id) ON DELETE CASCADE
);

CREATE TABLE api_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  credential_hash text NOT NULL UNIQUE,
  scopes text[] NOT NULL CHECK (cardinality(scopes) > 0 AND scopes <@ ARRAY['read', 'write', 'delete']::text[]),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
CREATE INDEX api_credentials_user_idx ON api_credentials (user_id, created_at DESC);
