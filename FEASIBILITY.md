# Feasibility note: Darbhanga traffic heatmap at zero cost

## The short answer

The exact idea (count how many phones are at Bela Gumti right now, using Google's data) is **not possible legally or publicly**.

- Google collects location data from Android phones and Google Maps users, and uses it internally for the red/orange/green traffic lines in Google Maps. It does **not** publish raw device counts or device locations through any API, free or paid. That data is personal data, protected by Google's own terms and by India's Digital Personal Data Protection Act, 2023.
- Telecom operators (Jio, Airtel, Vi) also know tower-level crowd counts, but they sell that only as commercial "footfall analytics" contracts. Not free, not public.
- Any tool claiming to give you "live phone counts" for a place without the phone owners' consent is either scraping illegally or making it up.

So we cannot build "count the devices". We **can** build a useful personal traffic heatmap by combining sources that are free and legal.

## What we combine instead

| Source | What it gives | Cost | Used in v1 |
|---|---|---|---|
| **OpenStreetMap** map tiles | The base map of Darbhanga | Free | Yes |
| **OpenStreetMap data (Overpass API)** | Every shop, market, school, hospital, bus stand, rail level crossing ("gumti"), traffic signal and main road in Darbhanga, pulled automatically | Free | Yes |
| **Time-of-day model** | How busy each kind of place usually is at each hour and weekday (markets peak 11 AM to 1 PM and 5 to 8 PM, schools at opening and closing, crossings at commute hours, etc.) plus a festival switch for Chhath, Durga Puja, Diwali | Free (our own logic) | Yes |
| **Your own observations** | You tap "Log jam here" when you see or hear about a jam. These are saved on your laptop and pull the heatmap toward reality over time | Free | Yes |
| **TomTom Traffic API (optional)** | Real live speed vs normal speed on roads it covers, plus a live traffic colour overlay. Needs a free developer key; the free tier gives a daily allowance of requests, which is plenty for personal use. Coverage of small Darbhanga streets may be thin; main roads (NH-27, NH-527B, station road) are more likely covered | Free tier | Yes, if you paste a key |
| **Google Maps traffic view** | Google's own red/green lines, as a visual cross-check. We cannot read the data out of Google Maps, but the app gives a one-click "open this spot in Google Maps with traffic on" link | Free | Yes (link) |
| **Nominatim search** | Type a place name and jump to it | Free (fair use) | Yes |

### Honest limitation

Without live device data, most of the heatmap is a **prediction**: "this is how busy this place usually is now", built from what is there (markets, crossings, schools) and when. It becomes more accurate as you log real observations and if TomTom has live coverage. Treat it as a smart estimate, not a live measurement.

## Ideas for later (still zero cost)

1. **Indian Railways timings at the crossings.** Bela Gumti and other gumtis close when trains pass. Train timetables for Darbhanga Junction are public; adding them would let the model predict crossing closures minute by minute.
2. **Free hosting to share it.** The app is plain HTML/JS, so it can be put on GitHub Pages or Netlify for free and shared as a link. Your observations are stored only on your laptop unless you export them.
3. **Calibrate hotspot positions.** The starting coordinates for Bela Gumti, Allalpatti, Daryasrai and others are approximate. Drag them to the exact spot once in "Edit hotspots" mode and they are saved.
4. **Google Maps Platform free credit.** Google's Routes API reports traffic-aware travel time between two points. It has a monthly free usage allowance but needs a billing card on file, so it breaks the "zero money" rule in spirit. Left out of v1 on purpose.

## Sources checked

- TomTom pricing and Traffic API docs: https://developer.tomtom.com/pricing , https://docs.tomtom.com/traffic-api/
- HERE pricing (another free-tier option): https://developer.here.com/pricing
- OpenStreetMap Overpass API: https://wiki.openstreetmap.org/wiki/Overpass_API
- Nominatim usage policy: https://operations.osmfoundation.org/policies/nominatim/
