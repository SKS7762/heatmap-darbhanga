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
| **Google Routes API + Map Tiles API (optional)** | Live travel times on short trips between hotspots, worked out by Google from phones on the road, plus Google's live traffic colours on Google's own map | Free allowance (35,000 route checks and 700,000 map tiles a month in India); needs a card on file, app caps itself at 900 calls a day | Yes, if you paste a key (v5) |
| **HERE Traffic API (optional)** | A 0 to 10 jam score for every main road in Darbhanga, shown as its own coloured lines | Free plan, 1,000 requests a day, no card | Yes, if you paste a key (v5) |
| **Google Maps traffic view** | Google's own red/green lines, as a visual cross-check. We cannot read the data out of Google Maps, but the app gives a one-click "open this spot in Google Maps with traffic on" link | Free | Yes (link) |
| **Nominatim search** | Type a place name and jump to it | Free (fair use) | Yes |

### Honest limitation

Without live device data, most of the heatmap is a **prediction**: "this is how busy this place usually is now", built from what is there (markets, crossings, schools) and when. It becomes more accurate as you log real observations, and around hotspots it becomes a live reading once a Google key is set. Treat it as a smart estimate, not a live measurement.

## Ideas for later (still zero cost)

1. **Indian Railways timings at the crossings.** Bela Gumti and other gumtis close when trains pass. Train timetables for Darbhanga Junction are public; adding them would let the model predict crossing closures minute by minute.
2. **Free hosting to share it.** The app is plain HTML/JS, so it can be put on GitHub Pages or Netlify for free and shared as a link. Your observations are stored only on your laptop unless you export them.
3. **Calibrate hotspot positions.** The starting coordinates for Bela Gumti, Allalpatti, Daryasrai and others are approximate. Drag them to the exact spot once in "Edit hotspots" mode and they are saved.
4. ~~Google Maps Platform free allowance~~: added in v5 (see the README's Live traffic keys section).

## Live coverage check, 5 December 2026, about 10:10 AM

The same view of Darbhanga was opened with live traffic on in four map apps:

- **Google Maps**: jams near the station and Kathalbari, on Darbhanga–Sakri Road and on the Donar–Sonki road.
- **HERE**: jams from Mufti Mohalla to Bhatiyarisarai and on NH-27 near Bela; every main road had a reading.
- **TomTom**: every road green. It has the roads but almost no live data from Darbhanga, so it was removed in v5.
- **Mappls**: its website would not load the map, so it was not checked.

Also looked at and ruled out for a free personal tool: Google Popular Times (no public API; scraping breaks Google's terms), phone network crowd counts (sold only to businesses), Waze for Cities (government and road operators only), smart-city CCTV (Darbhanga is not one of Bihar's smart cities), satellite images (too coarse and too infrequent), WiFi/Bluetooth sensing (needs hardware at every junction).

## Sources checked

- Google Maps Platform India pricing: https://developers.google.com/maps/billing-and-pricing/pricing-india
- Google Routes API billing (traffic-aware = Pro): https://developers.google.com/maps/billing-and-pricing/sku-details/routes
- Google rule that Routes data goes on a Google map: https://cloud.google.com/maps-platform/terms/maps-service-terms
- Google Map Tiles API sessions (incl. live traffic layer): https://developers.google.com/maps/documentation/tile/session_tokens
- HERE Traffic API coverage (India: flow and incidents): https://docs.here.com/traffic-api/docs/here-traffic-api-v7-coverage-information
- HERE acceptable use policy: https://legal.here.com/acceptable-use-policy
- Economists measuring congestion in 154 Indian cities with Google travel times: https://nber.org/papers/w25218
- OpenStreetMap Overpass API: https://wiki.openstreetmap.org/wiki/Overpass_API
- Nominatim usage policy: https://operations.osmfoundation.org/policies/nominatim/
