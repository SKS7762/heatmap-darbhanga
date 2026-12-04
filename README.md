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
- **TomTom live traffic (optional, free)**: sign up at https://developer.tomtom.com, copy your API key, paste it under *Data & settings*. The app then measures real current speed vs normal speed at each hotspot and can draw TomTom's live traffic lines.
- **Export my data / Import data**: save your hotspots and logs to a .json file, or share them with someone else who opens the same app.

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
