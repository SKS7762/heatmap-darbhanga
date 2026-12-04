// Darbhanga city settings and starting hotspots.
// Coordinates marked approx:true are rough guesses. Open the app, turn on
// "Edit hotspots", and drag each pin to the exact spot. Your changes are saved
// in the browser; use "Export hotspots" to save them back into a file.
//
// type decides the hourly busy pattern (see PROFILES in app.js):
//   market, school, rail_crossing, hospital, transit, junction, worship, office
// weight: how big the place is (1 = a major city chokepoint, 0.5 = medium).

window.DARBHANGA = {
  center: [26.1542, 85.8960],
  zoom: 14,
  // south, west, north, east: the area we pull OpenStreetMap data for
  bbox: [26.090, 85.840, 26.200, 85.950],
};

window.SEED_HOTSPOTS = [
  { id: "bela-gumti",   name: "Bela Gumti (rail crossing)", type: "rail_crossing", lat: 26.1668, lon: 85.9048, weight: 1.0, approx: true },
  { id: "allalpatti",   name: "Allalpatti",                 type: "market",        lat: 26.1660, lon: 85.8800, weight: 0.9, approx: true },
  { id: "daryasrai",    name: "Daryasrai",                  type: "market",        lat: 26.1500, lon: 85.8880, weight: 0.8, approx: true },
  { id: "tower-chowk",  name: "Tower Chowk",                type: "market",        lat: 26.1530, lon: 85.8975, weight: 1.0, approx: true },
  { id: "dbg-junction", name: "Darbhanga Junction station", type: "transit",       lat: 26.1600, lon: 85.9000, weight: 1.0, approx: true },
  { id: "laheriasarai", name: "Laheriasarai Tower",         type: "market",        lat: 26.1285, lon: 85.8990, weight: 0.9, approx: true },
  { id: "dmch",         name: "DMCH (Medical College Hospital)", type: "hospital", lat: 26.1360, lon: 85.8935, weight: 0.9, approx: true },
  { id: "donar-chowk",  name: "Donar Chowk",                type: "junction",      lat: 26.1440, lon: 85.8800, weight: 0.8, approx: true },
  { id: "bus-stand",    name: "Bus stand (Laheriasarai)",   type: "transit",       lat: 26.1250, lon: 85.8960, weight: 0.8, approx: true },
  { id: "shyama-mandir",name: "Shyama Mai Mandir",          type: "worship",       lat: 26.1590, lon: 85.8860, weight: 0.7, approx: true },
];
