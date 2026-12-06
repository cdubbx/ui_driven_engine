CREATE TABLE lesson_tracker_progress (
  user_id uuid NOT NULL,
  lesson_id uuid NOT NULL,
  component_id text NOT NULL CHECK (component_id ~ '^[A-Za-z_][A-Za-z0-9_-]{0,63}$'),
  item_id text NOT NULL CHECK (item_id ~ '^[A-Za-z_][A-Za-z0-9_-]{0,63}$'),
  completed boolean NOT NULL,
  completed_at timestamptz,
  PRIMARY KEY (user_id, lesson_id, component_id, item_id),
  FOREIGN KEY (user_id, lesson_id) REFERENCES lessons(user_id, id) ON DELETE CASCADE,
  CHECK (completed = (completed_at IS NOT NULL))
);
