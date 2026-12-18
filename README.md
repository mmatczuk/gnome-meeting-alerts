# Meeting Alerts

GNOME Shell extension that alerts you before meetings and lets you join them in one click.

- The top bar shows your next meeting from 60 minutes before it starts. Its menu lists today's meetings, with Join on the ones you can join now.
- 5 minutes and again 1 minute before a meeting starts, a persistent notification appears with Join, and plays a sound. Joining skips the second one.
- Meetings come from the calendars you choose in Settings, through GNOME Online Accounts. Sync Now there fetches calendar changes right away.

Supports GNOME Shell 51.

![Top bar menu with today's meetings and Join](screenshots/menu.png)

![Meeting alert with Join](screenshots/alert.png)

![Settings with calendars, Sync Now, alert and top bar options](screenshots/settings.png)

## Install

Download the zip from the latest release, then:

```sh
gnome-extensions install gnome-meeting-alerts@mmatczuk.zip
```

Log out and back in, then enable it in the Extensions app.

## Develop

```sh
npm ci
npm run lint
npm run pack
```

`npm run lint` runs ESLint, a TypeScript check of the JavaScript, the settings schema check and [shexli](https://pypi.org/project/shexli/). It needs `uvx`, `glib-compile-schemas` and `zip`.

`npm run pack` builds `dist/gnome-meeting-alerts@mmatczuk.zip`.

CI lints every push. Pushing a `v*` tag also publishes a release with the zip.
