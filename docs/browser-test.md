# Browser test

`npm run test:browser` drives headless Chromium (Playwright) against Latte's dev server and a local Pane.
It signs in with Pane's `pane:test-session` command, so no WorkOS login is needed. It is not part of
`npm test`, because it needs a running Pane.

## What it checks

1. A signed-in admin reaches the dashboard (`dashboard.png`).
2. The declared `site.title` setting edited in two tabs (restored afterwards): the second save shows "Someone else changed this setting"
   (`settings-conflict.png`).
3. The first record of the disposable `notes` table (see "Record fixture") opened in two tabs before either saves: the first save
   works, the second shows "Someone else changed this record" (`records-conflict.png`), and a fresh read still shows the first
   tab's title. The original title is put back afterwards, even when an assertion fails.
4. From the shell (the Records entry, then the table), the `notes` table (`ui.list.page_size` 10, 16 rows): Next shows
   the second page and Previous the first; a search for "Note 15" returns one row and "Clear search" lists the table again;
   Edit opens the row prefilled, a changed title shows in the list after a reload, and Cancel returns to the list
   (`records-journey.png`). The title is put back afterwards.
5. Shell navigation (`shell-navigation.png`): Dashboard, Records, All tables, the `notes` table, Edit, Cancel, then Back and Forward.
   The document is never reloaded, the shell element stays mounted, "Checking your Pane session" never shows, no extra
   `/session` request is made, and the active menu entry follows the URL. A hard refresh of the table URL still loads it.
6. Session expiry: with the session cookie cleared, the next navigation makes several requests that fail together and the app
   starts exactly one sign-in (one `login-intents` request).

Screenshots go to `browser-test-output/` (git-ignored); attach them to the pull request. The run exits
non-zero when a test fails and lists any console errors it saw (the 412 the conflict test causes on purpose is ignored).

## Run it

1. Start a local Pane with `APP_ENV=local`, `PANE_TEST_LOGIN=true`, `SESSION_DRIVER=file` (or `database`)
   and migrate it (`php artisan migrate`). See Pane's README, "Signing in from a browser test".
2. Declare the test setting once:
   `php artisan settings:declare <latte>/scripts/browser-test-settings.json`.
   Install the record fixture once (see "Record fixture"):
   `APP_TABLE_PREFIX=bt_ php artisan app:install <latte>/scripts/browser-test-data`.
3. Serve Pane on `http://localhost:8000` (for example `php -S localhost:8000 -t public public/index.php`).
4. Build the shared package and start Latte: `npm run build --workspace @erme2/latte`, then `npm run dev`
   (the dev server proxies `/pane` to port 8000).
5. Run `npm run test:browser -- --pane-dir=<path to the Pane checkout>`.

## Run it against Pane in Docker

This is the path used with Latte's Docker dev stack (`docker compose up`, see the README). Every
command below was run on a Mac with Docker Desktop and mkcert. `<pane>` and `<latte>` are the two checkouts.

1. Start Pane's stack. It joins the shared `pane_laravel` network that Latte's Nginx proxies to:
   `cd <pane> && docker compose up -d`.
2. Create the throwaway database once (the test must not touch the shared `laravel` database):
   `docker compose exec -T db mariadb -uroot -proot -e "CREATE DATABASE IF NOT EXISTS pane_browser_test; GRANT ALL PRIVILEGES ON pane_browser_test.* TO 'laravel'@'%'; FLUSH PRIVILEGES;"`
3. Start the app container on that database. The override file only changes `DB_DATABASE`:
   `docker compose -f docker-compose.yml -f <latte>/scripts/browser-test-docker/compose.yml up -d app`
4. Migrate, declare the test setting and install the record fixture (all inside the container, from `<pane>`):
   ```bash
   docker compose exec -T app php artisan migrate --force
   docker compose cp <latte>/scripts/browser-test-settings.json app:/tmp/browser-test-settings.json
   docker compose exec -T app php artisan settings:declare /tmp/browser-test-settings.json
   docker compose cp <latte>/scripts/browser-test-data app:/tmp/browser-test-data
   docker compose exec -T -e APP_TABLE_PREFIX=bt_ app php artisan app:install /tmp/browser-test-data
   ```
5. Start Latte's stack. It needs the local env file and HTTPS certificate (README, "Run With Docker"):
   `cd <latte> && cp .env.docker.example .env.docker && ./bash/generate-certs.sh && docker compose up -d`.
   Check it: `https://latte.localhost` returns the app shell.
6. Once per machine, in `<latte>`: `npm ci` and `npx playwright install chromium`.
7. Run the test. Node must trust mkcert's root certificate, because the test fetches Latte's config over HTTPS:
   ```bash
   cd <latte>
   NODE_EXTRA_CA_CERTS="$(mkcert -CAROOT)/rootCA.pem" \
   LATTE_URL=https://latte.localhost \
   PANE_DIR=<pane> \
   PANE_SESSION_COMMAND='docker compose exec -T -e PANE_TEST_LOGIN=true app php artisan pane:test-session --role=admin' \
   npm run test:browser
   ```
   `PANE_SESSION_COMMAND` runs inside `PANE_DIR`, so the container's session cookie is printed there. Expected output: three `ok` lines and
   `screenshots: browser-test-output/`.

Afterwards, `docker compose down` in `<latte>` and `<pane>` stops the stacks. To drop the throwaway database:
`docker compose exec -T db mariadb -uroot -proot -e "DROP DATABASE pane_browser_test"`.

## Record fixture

`scripts/browser-test-data/` is an `app:install` data folder: a migration that creates the `bt_notes` table (`id`, `title`) with one
row (`id` 1, "Browser test note"), and a map that makes it writable in Latte at `/records/install/notes`. It holds no secrets and
exists only for this test. Run it against a throwaway local Pane with its own database, never against production or a shared dev
install: the test edits that row (and puts it back).

Once per machine: `npx playwright install chromium`.

Options: `LATTE_URL` (default `http://localhost:5173`), `PANE_DIR` (instead of `--pane-dir`),
`PANE_SESSION_COMMAND` (default `php artisan pane:test-session --role=admin`, run inside the Pane directory;
use it when Pane runs in a container), `BROWSER_TEST_OUTPUT`.

The test replaces `latte-config.json`'s `expectedOrigin` with `LATTE_URL`'s origin inside the browser only;
the file in the repository is not changed.
