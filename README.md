# Habit Tracker

A tiny installable web app (PWA) to track habits day by day: count the days without something or log the days you did something. Hosted on GitHub Pages, with a daily push reminder sent by a scheduled GitHub Action.

Data is stored only on the device (localStorage). Use Settings → Export CSV / Back up to get it out.

## Setup

1. Push this repo to GitHub as a public repo named `habit-tracker`.
2. Settings → Pages → Deploy from a branch → `main` / root.
3. Settings → Secrets and variables → Actions → add:
   - `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` from `.vapid-keys.json` (not committed)
   - `VAPID_SUBJECT`: `mailto:` followed by any email of yours
4. On the iPhone, open `https://<user>.github.io/habit-tracker/` in Safari → Share → Add to Home Screen.
5. Open the app from the icon → Settings → Turn on reminders → Copy, and save it as the `PUSH_SUBSCRIPTION` secret.
6. Actions → Daily reminder → Run workflow to test.

The reminder runs at 00:00 UTC (21:00 in Brasília). Change the cron in `.github/workflows/daily-reminder.yml` to adjust.

GitHub pauses scheduled workflows after 60 days without repo activity. The workflow's `keepalive` job re-enables itself through the API on every run to prevent that; if it ever gets paused anyway, re-enable it in the Actions tab.

## Run locally

```sh
python3 -m http.server 8000
```
