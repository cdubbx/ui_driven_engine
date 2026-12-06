CREATE TABLE lesson_quiz_attempts (
  user_id uuid NOT NULL,
  lesson_id uuid NOT NULL,
  component_id text NOT NULL,
  attempt_id uuid NOT NULL,
  result jsonb NOT NULL CHECK (jsonb_typeof(result) = 'object'),
  submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (user_id, lesson_id, component_id, attempt_id),
  FOREIGN KEY (user_id, lesson_id) REFERENCES lessons(user_id, id) ON DELETE CASCADE
);
