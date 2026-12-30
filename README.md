# Daily Routine

An Android app for your daily routine. Check off your tasks during the day, and they uncheck themselves when the day ends, so every morning starts fresh. Your history is kept, so you get streaks and statistics. It can also block distracting websites, on a schedule or with a daily time allowance.

Everything runs on the phone. There is no server and no account: the data lives in a local SQLite database, and the app works offline.

## Features

**Today**
- Two kinds of task:
  - **Daily routine**: repeats every day or on chosen weekdays, and unchecks itself every new day.
  - **Long-term task**: something you work on for days and finish once. It never resets and has no daily check mark: it stays on your list until you end it. It can have a due date (it shows under "Coming up" until then, and as overdue after) or none.
- **End** any task, daily or long-term, with its flag button. It stops repeating, stops reminding, leaves your lists and moves to History.
- Today shows them in separate sections: Daily routine, Long-term tasks and Coming up. The progress card counts the daily routine.
- Tap to check. A task can be counted, like "Drink water ×8": each tap adds one.
- At the start of a new day every task is unchecked automatically. Nothing is deleted: each day's check marks are stored separately, which is what the streaks and charts are built from.
- If you stay up late, the new day can start at 1–5 AM instead of midnight (Settings).
- Long-press a task to end, edit, mark done, undo one, uncheck for today, archive or delete.
- Categories with colors, a drawn icon (or your own emoji) and a color per task, notes, and filter chips.
- Optional reminder per task at a time you choose (times show as AM/PM). A reminder doesn't ring if the task is already done; a long-term task is reminded every day until it's ended.
- Hold the dots on a task and drag it to reorder, on Today or in All tasks. Categories reorder the same way.
- A new category can be added right from the task editor, and every change shows at once.
- Hide finished tasks, archive and restore.

**History**
- Every task you ended, newest first, by month: when it ended, how many days it took, and for daily tasks how often it was done. Filter by long-term or daily.
- **Bring back** makes an ended task active again. Its old check marks are kept.

**Stats**
- Daily routine: today's progress, perfect-day streak and best streak, 7 and 30 day completion rates.
- Long-term tasks: how many are open and how many were ended in the last 7 days and in all.
- This week's bars and a 12-week heatmap.
- Per task: current and best streak, 30-day rate and total times done.

**Focus (website blocking)**
- A list of websites to block, each with its own mode:
  - **Always** blocked.
  - **Schedule**: blocked on chosen days between two times (overnight windows work).
  - **Daily limit**: a number of minutes per day. You open the site for 5, 15 or 30 minutes at a time from the app; when the time is used up it stays blocked until tomorrow.
- **Focus session**: blocks every site on the list for 25 minutes to 3 hours, and can't be bypassed with an unlock while it runs.
- Blocked visits today, in the last 7 days and in all, per day and per site for the last 7 days.
- For sites with a daily limit, the minutes actually used today against the limit.

**Your data**
- Export a backup file and restore it later (Settings).

## How the website blocker works

Android only lets one kind of app see every website a phone opens: a VPN. The blocker is a local VPN that carries nothing but DNS lookups, inside the phone. When the phone looks up a blocked site, the app answers "no such site", so it doesn't open, in any browser or app. Every other lookup goes to your normal DNS server unchanged, and the rest of your traffic doesn't go through the VPN at all. Nothing leaves the phone and nothing is logged except how many times each blocked site was stopped per day.

Things to know:
- Android asks for permission the first time you turn blocking on, and shows a key icon while it's active.
- Only one VPN can run at a time. If you use another VPN, the blocker stops.
- If **Private DNS** is set to a specific provider (Android Settings > Network > Private DNS), or Chrome's **Use secure DNS** is on with a custom provider, lookups skip the blocker. Set Private DNS to Off or Automatic.
- A site that was open just before you blocked it can keep loading for a minute, because the browser remembers its address for a short while.
- To keep the blocker on after a restart, turn on **Always-on VPN** for Daily Routine in Android's VPN settings (the Focus screen has a button for it).

## Install the APK

Every push to `main` and every pull request builds an APK with GitHub Actions.

1. Open the repository's **Actions** tab and pick the latest **Android APK** run.
2. Download the **daily-routine-apk** artifact at the bottom of the run and unzip it.
3. Copy the `.apk` to your phone and open it. Android asks you to allow installing apps from that source (your browser or file manager) the first time.

Pushing a tag such as `v1.0.0` also publishes the APK on a GitHub release.

### Updating without losing data

Installing a newer APK over the app updates it in place, and the tasks, history, settings and blocked sites stay. That works because every build:
- keeps the same package name (`com.husseindeeb.dailyroutine`),
- is signed with the same key, pinned in `signing/` and checked by the workflow (see `signing/README.md`),
- has a higher `android.versionCode` in `app.json` (raise it for every release),
- only ever adds database migrations. A migration that has shipped is never edited, and `tests/upgrade.test.ts` checks that a database from version 1.0 or 1.1 comes through with every row intact.

Don't uninstall the old app first: uninstalling deletes its data. Exporting a backup in Settings before an update is a good habit anyway.

The key is the standard Android debug key. That's fine for installing on your own phone and for updating it with later builds from the same workflow, but not for the Play Store.

## Project layout

```
src/
  app/            Screens (Expo Router). (tabs)/ holds Today, History, Stats, Focus and Settings.
  components/     Shared UI pieces, task row, charts.
  services/       App logic: daily reset, stats, reminders, blocker, backups.
  repositories/   The only code that talks SQL.
  db/             Migrations and the database interface.
  domain/         Pure logic with no dependencies: dates, schedules, streaks, block rules.
modules/
  site-blocker/   Local native module (Kotlin): the VPN service that blocks websites.
tests/            Node tests for domain logic, repositories and services.
```

Screens call services, services call repositories, and only repositories run SQL. The domain folder has no imports from React Native or Expo, so it's tested directly in Node with the built-in `node:sqlite`.

The daily reset needs no background job: a check mark is stored for a task and a day (`completions` table, keyed by task and date). "Done today" means there's a mark for today's date, so when the date changes the list is unchecked by itself. Ending a task sets `ended_on` and `ended_at` on it, and every active list leaves those tasks out. The app also refreshes the screen at the day boundary and when it comes back to the foreground.

## Develop

Requires Node 22.

```bash
npm install
npm test            # domain, repository and service tests
npm run typecheck
```

To run on a phone or emulator you need the Android SDK and JDK 17, then:

```bash
npx expo prebuild --platform android
npx expo run:android
```

Expo Go can't run this app, because the website blocker is a custom native module.
