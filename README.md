# Headache diary

A private daily headache and migraine diary that runs in the browser and can be added to a phone's home screen. It works without signal.

**This repository holds the app's code only.** Diary entries stay on the phone, with an optional backup to a Google Sheet that you own. Please don't add backups, exports or setup files here, because this repository is public.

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
