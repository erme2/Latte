# Browser test

`npm run test:browser` drives headless Chromium (Playwright) against Latte's dev server and a local Pane.
It signs in with Pane's `pane:test-session` command, so no WorkOS login is needed. It is not part of
`npm test`, because it needs a running Pane.

## What it checks

1. A signed-in admin reaches the dashboard (`dashboard.png`).
2. The declared `site.title` setting edited in two tabs (restored afterwards): the second save shows "Someone else changed this setting"
   (`settings-conflict.png`). Latte#123 will add the same check for records.

Screenshots go to `browser-test-output/` (git-ignored); attach them to the pull request. The run exits
non-zero when a test fails and lists any console errors it saw (the 412 the conflict test causes on purpose is ignored).

## Run it

1. Start a local Pane with `APP_ENV=local`, `PANE_TEST_LOGIN=true`, `SESSION_DRIVER=file` (or `database`)
   and migrate it (`php artisan migrate`). See Pane's README, "Signing in from a browser test".
2. Declare the test setting once:
   `php artisan settings:declare <latte>/scripts/browser-test-settings.json`.
3. Serve Pane on `http://localhost:8000` (for example `php -S localhost:8000 -t public public/index.php`).
4. Build the shared package and start Latte: `npm run build --workspace @erme2/latte`, then `npm run dev`
   (the dev server proxies `/pane` to port 8000).
5. Run `npm run test:browser -- --pane-dir=<path to the Pane checkout>`.

Once per machine: `npx playwright install chromium`.

Options: `LATTE_URL` (default `http://localhost:5173`), `PANE_DIR` (instead of `--pane-dir`),
`PANE_SESSION_COMMAND` (default `php artisan pane:test-session --role=admin`, run inside the Pane directory;
use it when Pane runs in a container), `BROWSER_TEST_OUTPUT`.

The test replaces `latte-config.json`'s `expectedOrigin` with `LATTE_URL`'s origin inside the browser only;
the file in the repository is not changed.
