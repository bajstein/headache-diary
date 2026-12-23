# Headache diary

A private daily headache and migraine diary that runs in the browser and can be added to a phone's home screen. It works without signal.

**This repository holds the app's code only.** Diary entries stay on the phone, with an optional backup to a Google Sheet that you own. Please don't add backups, exports or setup files here, because this repository is public.

## Put it on your phone

Open **https://bajstein.github.io/headache-diary/** on the phone, then follow the steps for your type of phone.

### iPhone

1. In Chrome, tap the **Share** button (a square with an arrow pointing up) at the right-hand end of the address bar. In Safari, it's at the bottom of the screen, or inside the **…** menu on newer versions.
2. Scroll down the list and tap **Add to Home Screen**. If it isn't there, look under **More** or **Edit Actions**, or open the page in Safari and try again.
3. If you see **Open as Web App**, leave it switched on. Tap **Add**.
4. Open the diary from its new Home Screen icon, and always use it from there.

> **Add it to the Home Screen before you enter anything.** On an iPhone, the Home Screen app keeps its own separate diary. Anything entered in the browser tab won't be in it.

### Android

1. In Chrome, tap the **three dots** at the top right of the screen.
2. Tap **Add to Home screen**, then **Install**. Some phones just say **Install app**.
3. Open the diary from its icon.

Anything you've already entered in Chrome will be there too.

### The first time you open it

- **Bringing in an earlier diary:** copy your backup or setup file to the phone, then go to **More**, then **Backup file**, and choose it.
- **Medicines and limits:** go to **More**, then **Medicines**, to list what you take. The medication limits are under **More**, then **Medication use**.
- **Weather:** go to **More**, then **Weather**, and add your town.
- **Backing up:** go to **More**, then **Google Drive backup**, and follow the steps. On an iPhone, the sheet's "Connect this phone" link opens in the browser, so copy the link it gives you and paste it into the Home Screen app.

### Updates

When there's a new version, the app offers a **Restart** button the next time you open it with signal. Your entries aren't affected.

## What's here

| Folder | What it is |
|---|---|
| `docs/` | The finished app, which GitHub Pages serves |
| `src/` | The code it is built from |
| `google-backup/Code.gs` | The script for the optional Google Sheet backup |

## Weather

If you add a town, the app fetches daily weather from [Open-Meteo](https://open-meteo.com/) (data under CC BY 4.0). It sends a rough position and dates, and nothing about your health. Using the phone's location is optional and off by default.

## Turning on the web page

Go to Settings, then Pages. Under "Build and deployment", choose "Deploy from a branch", then branch `main` and folder `/docs`, and save.

## Building it yourself

```
npm install
npm run build
```

This rebuilds `docs/` from `src/`.

## Not medical advice

The diary records and summarises what you enter. It doesn't diagnose, and its medication limits can be changed to match what your clinic advises. The migraine suggestion follows the ICHD-3 criteria.

## Licences

The app is under the GNU General Public License v3.0. It includes [ExcelJS](https://github.com/exceljs/exceljs) (MIT), [JSZip](https://github.com/Stuk/jszip) (MIT or GPL-3.0) and the [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) typeface (SIL Open Font License 1.1).
