# Headache & Migraine Diary

A private daily headache and migraine diary that runs in the browser and can be added to a phone's home screen. It works without signal. This app was built as a free replacement for the discontinued N1-Headache app by Curelator. It is able to be provided free as the database is stored locally on your device, and not on a server that incurs cost. The local database can be backed up using Google Drive via the app, or manually backed up.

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

- **Bringing in an earlier diary:** the app uses .json format to import and then store your data. You may need to convert your existing data into .json format first. To do this, see [Bringing in your own records](#bringing-in-your-own-records).
- **Importing the .json file** Once you have your .json setup file created (including backups created by the app), copy it to the phone you want to use (or to a cloud provider you can access from your phone), then in the app, go to **More**, then **Backup file**, and select the .json file. 
- **Medicines and limits:** go to **More**, then **Medicines**, to list what you take. The medication limits are under **More**, then **Medication use**.
- **Weather:** go to **More**, then **Weather**, and add your town.
- **Backing up:** go to **More**, then **Google Drive backup**, and follow the steps. On an iPhone, the sheet's "Connect this phone" link opens in the browser, so copy the link it gives you and paste it into the Home Screen app.

### Updates

When there's a new version, the app offers a **Restart** button the next time you open it with signal. Your entries aren't affected.

## Bringing in your own records

If you've kept a diary in Excel or something similar, you can load it into the app. The app can't read a spreadsheet directly, so the records first have to be turned into a JSON file, which is a plain text file with a fixed layout. You can:

- [ask an AI assistant to convert it](#converting-with-an-ai-assistant), which suits most spreadsheets and even some PDF files, or
- [convert it yourself with an Excel formula](#converting-it-yourself-in-excel), which keeps your records on your computer.

Both use the layout described in [The JSON file](#the-json-file).

### Before you start

- **Decide what the gaps mean.** If your spreadsheet only lists headache days, were the other days pain-free, or just not written down? Add a pain-free entry only for days you know were pain-free. The app lists every missing day, from your first entry up to yesterday, under "earlier days to fill in".
- **Use numbers for pain.** The app scores pain from 0 to 10. If you wrote mild, moderate or severe, you could use 2, 5 and 8, but the app will show them as if they were exact scores. Otherwise, leave the scores out.
- **Keep the file private.** It's your health record. Don't add it to this repository or attach it to a GitHub issue.

### Converting with an AI assistant

This sends your health records to whichever AI service you use, so check that you're happy with its privacy terms, and remove names and anything else it doesn't need. To avoid sending your records at all, give it only your column headings and a few made-up rows, and ask for a script that you can run on your own computer.

1. Start a chat and attach your spreadsheet.
2. Copy [The JSON file](#the-json-file) section below, down to the end of "Attacks", and paste it in.
3. Add this request:

```text
Convert my headache diary [SPREADSHEET or PDF] file(s) into one JSON file for the Headache diary app, following the format I've pasted.

Before converting, show me how you will map each of my columns and values, and ask me about anything unclear. In particular, ask:
- whether dates are day/month or month/day, if you can't tell
- whether days with no entry were pain-free or just not recorded
- how to turn words such as "mild" or "severe" into 0-10 scores
- which class each medicine belongs to, if you aren't sure

Rules:
- Use only the field names and codes in the format. Never invent a value. If something is missing or unclear, leave that field out.
- Use one entry per date. If a date has several rows, combine them: the highest worst score, the total of each medicine, and all the notes.
- Put anything useful that has no matching field in that day's "note".
- Convert with a script, not by hand, so that no rows are missed.
- Check that the result is valid JSON, that no date is repeated or in the future, and that every medicine used is listed in settings.meds.

Give me the result as a file called my-diary-setup.json. Then tell me the number of rows read, days written, migraine days, background headache days and pain-free days, the first and last dates, and anything you left out.
```

4. Compare those totals with your spreadsheet, and check a few days yourself. AI assistants can make mistakes.
5. [Load the file](#loading-the-file).

### Converting it yourself in Excel

This needs Excel 2019 or later, or Microsoft 365. It covers the main fields. You can add the others by following the same pattern.

1. Arrange a copy of your records like this, with headings in row 1 and one row per date. Column A must contain real Excel dates.

   | A | B | C | D | E | F | G | H | I | J |
   |---|---|---|---|---|---|---|---|---|---|
   | Date | Pain | Type | Worst | Average | Period | Paracetamol | Ibuprofen | Sumatriptan | Note |
   | 04/03/2025 | Yes | M | 7 | 5 | No | 2 | | 1 | Long drive |
   | 05/03/2025 | No | | | | No | | | | |

   **Pain** and **Period** are Yes or No. **Type** is M for migraine or H for background headache. The medicine columns are the amount taken. Leave a cell empty if you don't know, but rows with no **Pain** answer are skipped.

2. Paste this into K2, then fill it down to your last row:

   ```text
   =IF(OR(A2="",B2=""),"","{"&TEXTJOIN(",",TRUE,"""date"":"""&TEXT(A2,"yyyy-mm-dd")&"""","""src"":""app"",""imported"":true,""updated"":1,""done"":true",IF(B2="Yes","""pain"":true","""pain"":false"),IF(C2="","","""kind"":"""&C2&""""),IF(D2="","","""worst"":"&D2),IF(E2="","","""avg"":"&E2),IF(F2="","",IF(F2="Yes","""period"":true","""period"":false")),IF(COUNT(G2:I2)=0,"","""acute"":{"&TEXTJOIN(",",TRUE,IF(N(G2)>0,"""paracetamol"":"&G2,""),IF(N(H2)>0,"""ibuprofen"":"&H2,""),IF(N(I2)>0,"""sumatriptan"":"&I2,""))&"}"),IF(J2="","","""note"":"""&SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(J2,"\","\\"),"""","\"""),CHAR(13),""),CHAR(10),"\n"),CHAR(9)," ")&""""))&"},")
   ```

   To use other medicines, change the column headings and the matching names in the formula, such as `paracetamol`.

3. Open a plain text editor such as Notepad, and paste in this outline. List your own medicines under `meds`, as explained in [Medicines](#medicines).

   ```text
   {
     "app": "headache-diary",
     "version": 1,
     "settings": {
       "meds": [
         { "id": "paracetamol", "label": "Paracetamol 500mg", "role": "acute", "cls": "simple", "usual": 2 },
         { "id": "ibuprofen", "label": "Ibuprofen 200mg", "role": "acute", "cls": "simple", "usual": 2 },
         { "id": "sumatriptan", "label": "Sumatriptan 50mg", "role": "acute", "cls": "triptan", "usual": 1 }
       ]
     },
     "days": [
   PASTE COLUMN K HERE
     ]
   }
   ```

4. Copy the filled cells in column K, from K2 down, and paste them over `PASTE COLUMN K HERE`. **Delete the comma after the very last `}` you pasted**, or the file won't load.
5. Save it as `my-diary-setup.json`. In Notepad, set "Save as type" to "All files" and the encoding to UTF-8.
6. [Load the file](#loading-the-file).

### Loading the file

Before adding anything, the app checks the file and shows you what it found: new days, days you already have, and a "Check these first" list of anything it didn't understand. Those values are left out, and the rest of the file still loads. It can't tell whether your answers are right, only whether they fit the format. **There is no undo**, so try it on a computer first:

1. Open the [app](https://bajstein.github.io/headache-diary/) in a computer's browser. This is a separate diary from the one on your phone, unless you connect both to the same Google Sheet, so don't connect it while testing.
2. Go to **More**, then **Backup file**, and choose your file under "Load a backup or imported history". Read the summary. If anything is listed under "Check these first", correct the file and choose it again. Then tap **Add them**.
3. Look through the calendar, and open several days to compare them with your spreadsheet.
4. When it's right, copy the file to your phone and load it the same way. If you already have entries on the phone, save a backup there first. On an iPhone, load it in the Home Screen app, not the browser.

**If you find a mistake after loading,** correct the file, change `"updated": 1` to `"updated": 2` on every day and attack, and load it again. Go up by one each time, because otherwise the app keeps the version it already has. Days you've answered or changed in the app are never replaced by days marked `"imported": true`. Days you remove from the file are not removed from the app. Medicines already in the app aren't changed either, so correct those in **More**, then **Medicines**.

**Loading the same file twice is safe.** Days and attacks you already have are skipped, including an attack with the same start and end times under a different `id`.

**If the app says "That file isn't a diary backup",** the JSON has a mistake in it, or `app` or `days` is missing or wrong. The usual causes are a comma after the last entry, a missing comma between entries, or curly quotes (“ ”) instead of straight ones (").

### The JSON file

Here is a complete small example. `settings` and `attacks` are optional.

```json
{
  "app": "headache-diary",
  "version": 1,
  "settings": {
    "meds": [
      { "id": "paracetamol", "label": "Paracetamol 500mg", "role": "acute", "cls": "simple", "usual": 2 },
      { "id": "sumatriptan", "label": "Sumatriptan 50mg", "role": "acute", "cls": "triptan", "usual": 1 },
      { "id": "propranolol", "label": "Propranolol 80mg", "role": "preventive", "cls": "other", "usual": 1, "daily": true }
    ]
  },
  "days": [
    {
      "date": "2025-03-04",
      "src": "app",
      "imported": true,
      "updated": 1,
      "done": true,
      "pain": true,
      "kind": "M",
      "worst": 7,
      "avg": 5,
      "sym": ["oneside", "throb", "light", "noise"],
      "acute": { "paracetamol": 2, "sumatriptan": 1 },
      "prev": { "propranolol": 1 },
      "period": false,
      "impact": { "work": "half", "home": "missed", "social": "fine" },
      "x": {
        "sleep": { "hours": "6", "quality": "poor", "refreshed": "no", "exhausted": "1" },
        "mood": { "stress": "2" },
        "food": { "missed": "yes", "caffeine": "2", "foods": ["choc"] },
        "signs": { "signs": ["neck", "yawn"] }
      },
      "note": "Long drive the day before"
    },
    {
      "date": "2025-03-05",
      "src": "app",
      "imported": true,
      "updated": 1,
      "done": true,
      "pain": false
    }
  ],
  "attacks": [
    { "id": "import-2025-03-04-1", "start": 1741096800000, "end": 1741129200000, "kind": "M", "updated": 1 }
  ]
}
```

At the top level, `app` must be exactly `"headache-diary"`, `version` must be `1`, and `days` must be a list, even if it's empty.

#### Days

Use one entry per date. **Leave out any field you don't have.** Missing means "not answered", which is different from "no" or zero. Codes the app doesn't recognise are left out and listed before you load the file.

| Field | Needed? | What to put |
|---|---|---|
| `date` | Yes | The date as `"YYYY-MM-DD"`. Don't repeat dates: only one entry is used. Future dates are left out. |
| `src` | Yes | Always `"app"`. |
| `imported` | Yes | Always `true`. It stops the file from replacing answers you give in the app. |
| `updated` | Yes | `1`. Raise it when you load a corrected file. |
| `pain` | Yes | `true` for a day with any head pain, or `false` for a pain-free day. If you don't know, leave the whole day out. |
| `done` | Yes | Always `true`. Without it, days with pain show as "Not finished yet". |
| `kind` | | `"M"` for migraine or `"H"` for background headache, on days with pain only. If it's missing, the day counts as a background headache. |
| `worst`, `avg` | | Worst and average pain, as whole numbers from 0 to 10, on days with pain only. `avg` can't be higher than `worst`. |
| `sym` | | A list of symptom codes from the table below. `[]` means none. |
| `acute` | | Medicines taken for pain, as medicine `id` and amount: `{ "paracetamol": 2 }`. `{}` means nothing was taken. |
| `prev` | | Preventive medicines taken, in the same form. |
| `period` | | `true` or `false`. |
| `impact` | | What the pain stopped you doing, on days with pain only. See the table below. |
| `x` | | Sleep, mood, food and early warning signs. See the table below. |
| `note` | | Any text. |

These are the codes for symptoms, impact and the extra questions. Numbers here go in quotes, such as `"6"`.

| Field | Codes |
|---|---|
| `sym` | `oneside` on one side, `throb` throbbing, `worse` worse with movement, `nausea`, `vomit` vomiting, `light` light bothers me, `noise` noise bothers me, `aura` aura beforehand |
| `impact.work` | Work or study: `none` not planned, `fine` unaffected, `half` half or more lost, `missed` missed it all |
| `impact.home` | Housework: `none` not planned, `fine` unaffected, `half` half or more lost, `missed` not done |
| `impact.social` | Family, social or leisure plans: `fine` unaffected, `missed` |
| `x.sleep.hours` | `"4"` 4 or less, `"5"`, `"6"`, `"7"`, `"8"`, `"9"` 9 or more |
| `x.sleep.quality` | `poor`, `ok`, `good` |
| `x.sleep.refreshed` | Woke refreshed: `yes`, `no` |
| `x.sleep.exhausted` | `"0"` no, `"1"` a bit, `"2"` very |
| `x.mood.stress`, `x.mood.anxious`, `x.mood.low`, `x.mood.irritable` | Stress, anxiety, low mood, irritability: `"0"` none, `"1"` some, `"2"` a lot |
| `x.food.missed` | Missed a meal: `yes`, `no` |
| `x.food.water` | Drank enough water: `yes`, `no` |
| `x.food.caffeine`, `x.food.alcohol` | Number of drinks: `"0"`, `"1"`, `"2"`, `"3"`, `"4"` 4 or more |
| `x.food.foods` | A list: `choc` chocolate, `cheese` aged cheese, `meat` processed meat, `citrus`, `nuts`, `salty` salty food, `sweet` sweeteners, `msg` |
| `x.signs.signs` | A list: `neck` neck pain, `yawn` yawning a lot, `light` light sensitivity, `noise` noise sensitivity, `smell` smell sensitivity, `focus` poor concentration, `crave` food cravings |

#### Medicines

List every medicine used in `acute` or `prev` under `settings.meds`. Otherwise the app adds it without a type, and it won't count towards the medication limits until you set one in **More**, then **Medicines**.

This list is added to the one in the app. If a medicine is already there, with the same `id` or the same name and role, the app keeps its own version and uses that for the days in your file. A new app starts with `paracetamol`, `ibuprofen` and `aspirin`, and your file can replace the details of those until you change them.

| Field | What to put |
|---|---|
| `id` | A short unique name in lower-case letters and hyphens. Use the same one in `acute` and `prev`. |
| `label` | The name and strength to show in the app. |
| `role` | `"acute"` if taken for pain, or `"preventive"`. If you take a medicine both ways, list it twice, adding `-prev` to the preventive `id`, such as `naratriptan` and `naratriptan-prev`. |
| `cls` | `"triptan"`, `"simple"` for painkillers such as paracetamol, aspirin or ibuprofen, `"opioid"` for painkillers containing codeine or another opioid, or `"other"` for anything that shouldn't count towards the limits. |
| `usual` | The usual amount, such as `2` tablets. |
| `daily` | Optional. `true` for a preventive you take every day. |
| `half` | Optional. `true` if you sometimes take half a tablet. |
| `off` | Optional. `true` for a medicine you no longer take. Its history is kept. |

#### Attacks

Attacks add start and end times. Include them only if you recorded times. Without them, the days still appear in the calendar, but there are no hours of pain and the number of migraine attacks isn't counted.

| Field | What to put |
|---|---|
| `id` | A unique name, such as `"import-2025-03-04-1"`. Keep it the same if you correct the file. |
| `start`, `end` | Times on the hour, as milliseconds since 1 January 1970 UTC. The app shows them in UK time, so allow for British Summer Time. For example, 14:00 on 4 March 2025 is `1741096800000`. `end` must be after `start`. |
| `startApprox`, `endApprox` | Optional. `true` if the time is a rough guess. |
| `kind` | `"M"` or `"H"`, as for days. |
| `updated` | `1`. Raise it when you load a corrected file. |

Always give an `end`, because an attack without one is left out. Every date an attack covers also needs its own entry in `days`, with `"pain": true`.

## What's here

| Folder | What it is |
|---|---|
| `docs/` | The finished app, which GitHub Pages serves |
| `src/` | The code it is built from |
| `test/` | Tests for loading a file |
| `google-backup/Code.gs` | The script for the optional Google Sheet backup |

## Weather

If you add a town, the app fetches daily weather from [Open-Meteo](https://open-meteo.com/) (data under CC BY 4.0). It sends a rough position and dates, and nothing about your health. Using the phone's location is optional and off by default.

## Building it yourself

```
npm install
npm run build
```

This rebuilds `docs/` from `src/`. To run the tests for loading a file, use `npm test`.

## Not medical advice

The diary records and summarises what you enter. It doesn't diagnose, and its medication limits can be changed to match what your doctor advises. The migraine suggestion follows the ICHD-3 criteria.

## Licences

The app is under the GNU General Public License v3.0. It includes [ExcelJS](https://github.com/exceljs/exceljs) (MIT), [JSZip](https://github.com/Stuk/jszip) (MIT or GPL-3.0) and the [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) typeface (SIL Open Font License 1.1).
