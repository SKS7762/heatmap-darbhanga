# heatmap Darbhanga Bihar

A personal, zero-cost traffic heatmap for Darbhanga. Read **FEASIBILITY.md** first: it explains why live "device counts" from Google are not available, and what this app uses instead.

## Open it

1. Double-click **index.html**. It opens in your browser (Chrome or Edge). Internet is needed for the map and data.
2. Wait up to a minute the first time while it pulls OpenStreetMap data for Darbhanga (shops, markets, schools, hospitals, level crossings, main roads). After that it is saved and loads instantly.
3. Optional: `start-local-server.bat` serves it at http://localhost:8080 if you prefer.

## Use it

- **Click any spot** on the map: you get Light / Moderate / Heavy / Very heavy with a 0 to 100 score, the nearest hotspot, the usual worst hour, and a link to check Google Maps' own traffic view there.
- **Right now** is on by default. Untick it to drag the hour slider and pick a day to see predicted traffic at other times.
- **Festival** switch boosts markets, temples, transit and crossings for Chhath, Durga Puja, Diwali and wedding season.
- **Log jam here**: click where you saw traffic and choose how bad. Your logs feed the heatmap (strongly for the next 3 hours, and at the same hour on later days).
- **Edit hotspots**: the starting pins (orange = approximate position) for Bela Gumti, Allalpatti, Daryasrai, Tower Chowk, station, Laheriasarai, DMCH, Donar, bus stand, Shyama Mandir are rough guesses. Drag each to the exact spot once (it turns blue), or click it and use "Find by name". Click empty map to add new hotspots.
- **Live traffic (optional, free)**: add a Google key and a HERE key under *Data & settings*. See [Live traffic keys](#live-traffic-keys) below.
- **Export my data / Import data**: save your hotspots and logs to a .json file, or share them with someone else who opens the same app.

## Live traffic keys

Both are free for personal use. The keys are saved only in the browser where you paste them (do it once on the laptop and once on the iPhone).

**Google (main live source).** Google works out live travel times from phones moving on the roads, which is the closest legal thing to counting devices.

1. Go to https://console.cloud.google.com, create a project, and add a billing account. Google asks for a card, but this app stays inside the free monthly allowance.
2. Open *APIs & Services > Library* and enable **Routes API** and **Map Tiles API**.
3. Open *APIs & Services > Credentials > Create credentials > API key*. Under *Application restrictions* choose *Websites* and add `https://sks7762.github.io/*` (and `http://localhost:8080/*` if you use the local server). Under *API restrictions* allow only Routes API and Map Tiles API.
4. Safety locks, so it can't cost money: the app already stops itself at 900 Google calls a day. As a second lock, in *Google Maps Platform > Quotas* lower the Routes API Compute Routes limit (1,000 a day if it offers a daily limit). In *Billing > Budgets & alerts*, create a ₹100 budget with email alerts.
5. Paste the key into the app and press *Save keys*.

What the app does with it: every 15 minutes while the app is open (6 AM to 11 PM), it asks Google how long about 12 short trips between nearby hotspots take right now and on clear roads, in both directions. The slowdown feeds the heat around each hotspot, and the trips are listed under *Live trip times*. The app also stops itself at 900 Google calls a day. Google's rules say its data must be shown on a Google map, so with a key the background map switches to Google's map, with Google's live traffic colours on top (untick the layer to hide them).

Free allowance in India (checked December 2026): 35,000 live route checks a month and 700,000 map tiles a month.

**HERE (second opinion).**

1. Sign up at https://platform.here.com (the free plan needs no card).
2. Create an app, then create an API key for it.
3. Paste the key into the app and press *Save keys*.

Every 10 minutes the app makes one request that returns a 0 to 10 jam score for every main road in Darbhanga, and draws those roads green to dark red. HERE's rules don't allow mixing its data into other data, so its lines and readings are shown on their own and never change the heat score.

TomTom was removed in version 5: in a side-by-side check on 5 December 2026 it showed every Darbhanga road as clear while Google and HERE both showed jams.

## Files

| File | What it is |
|---|---|
| index.html | The app page |
| app.js | All the logic: data loading, time-of-day model, scoring, map |
| hotspots.js | Darbhanga area and the starting hotspot list (edit freely) |
| style.css | Look and feel |
| FEASIBILITY.md | What is and isn't possible, and the data sources |

## On your iPhone

1. Open https://sks7762.github.io/heatmap-darbhanga/ in Safari.
2. Tap the Share button, then **Add to Home Screen**. It opens full-screen like an app.
3. Tap the ◎ button to see traffic where you are (allow location when asked). Drag the bottom panel up for details.

Data you log on the phone stays on the phone. Use Export / Import to move it between laptop and phone.

## Sharing later

The folder is a static website. To share it as a link for free, upload the folder to GitHub Pages or Netlify Drop (https://app.netlify.com/drop). Each person's logs stay in their own browser.
