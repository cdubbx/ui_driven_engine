# Live workspace sign-up restored

The workspace form reached the application at `http://localhost:3000` but returned a generic database error. The running app’s `.env` pointed to PostgreSQL at `127.0.0.1:5432` with database and role `lesson_lab`. Homebrew PostgreSQL 17.2 was already listening there. An application-credential connection returned PostgreSQL error `28000` because the role did not exist. A local administrator check confirmed the database was also absent.

I created a dedicated login with no administrator privileges and a database owned by that login. Running `npm run db:migrate` through the project’s existing configuration applied `001_workspace.sql`. The app used the new database schema from its existing development process.

```mermaid
flowchart TD
    A[Workspace registration form] --> B[Running Next.js app on port 3000]
    B --> C[Homebrew PostgreSQL on port 5432]
    C --> D{Application login and schema available}
    D -->|Before setup| E[Missing role and database]
    E --> F[Create dedicated login and database]
    F --> G[Apply workspace migration]
    G --> D
    D -->|After setup| H[Registration succeeds and opens library]
```

## Verification

- Confirmed the workspace migration was recorded in the configured database.
- Registered a synthetic account in Chrome against the running application. The request returned HTTP 200 and opened the lesson library.
- Signed out and then signed in again in Chrome. Login returned HTTP 200 and reopened the library.
- Removed the single temporary test account. The user’s browser session and credentials were outside the test.

The workspace uses the existing Homebrew PostgreSQL instance. The project’s `.env` and application source stayed as they were.
