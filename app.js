/* Darbhanga Traffic Heatmap: v5
 * Zero-cost sources: OpenStreetMap (tiles + Overpass data), a time-of-day
 * model, your own logged observations, and optionally live traffic from
 * Google (Routes API + Map Tiles API) and HERE (Traffic API) free tiers.
 * Everything you save stays in this browser's localStorage.
 */
(() => {
  "use strict";

  const CFG = window.DARBHANGA;
  const LS = {
    hotspots: "dbg.hotspots.v1",
    obs: "dbg.observations.v1",
    osm: "dbg.osm.v1",
    gkey: "dbg.googleKey",
    hkey: "dbg.hereKey",
    usage: "dbg.liveUsage.v1",
  };
  const OSM_MAX_AGE_DAYS = 14;
  const OVERPASS_URLS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
  ];

  // ---------- storage ----------
  const load = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { console.warn("Could not save", k, e); return false; } };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ---------- time-of-day model ----------
  // How busy a place of each type is at each hour (0..23), 1 = its usual peak.
  const PROFILES = {
    market:        [.05,.03,.02,.02,.05,.15,.30,.45,.60,.75,.85,.95,1.0,.95,.85,.80,.85,.95,1.0,.95,.75,.45,.20,.10],
    school:        [0,0,0,0,0,.05,.30,.90,1.0,.50,.20,.20,.50,.90,.70,.30,.15,.10,.05,0,0,0,0,0],
    rail_crossing: [.15,.10,.10,.15,.30,.50,.70,.85,.95,.95,.85,.80,.80,.80,.80,.85,.95,1.0,1.0,.90,.70,.50,.30,.20],
    hospital:      [.20,.15,.15,.15,.20,.30,.45,.65,.85,1.0,1.0,.95,.90,.80,.70,.65,.60,.60,.55,.50,.45,.35,.25,.20],
    transit:       [.20,.15,.15,.30,.55,.80,.90,1.0,.90,.75,.65,.60,.60,.65,.70,.80,.90,1.0,.95,.85,.70,.50,.35,.25],
    junction:      [.10,.05,.05,.05,.10,.25,.45,.70,.90,1.0,.90,.80,.75,.75,.75,.80,.90,1.0,1.0,.90,.70,.45,.25,.15],
    office:        [0,0,0,0,0,.05,.10,.30,.70,1.0,.80,.60,.50,.50,.60,.80,1.0,.80,.40,.15,.05,0,0,0],
    worship:       [.05,.05,.05,.10,.40,.70,.60,.40,.30,.25,.20,.20,.20,.20,.20,.30,.50,.80,.70,.40,.20,.10,.05,.05],
    leisure:       [.05,.02,0,0,0,0,.05,.10,.15,.20,.30,.40,.50,.50,.50,.55,.65,.80,.95,1.0,.85,.50,.20,.10],
  };
  PROFILES.road = PROFILES.junction;
  // Day-of-week factors, index 0 = Sunday.
  const DAY = {
    school:  [.05, 1, 1, 1, 1, 1, .8],
    office:  [.2, 1, 1, 1, 1, 1, .7],
    market:  [1.1, 1, 1, 1, 1, 1, 1.05],
    worship: [1.2, 1.1, 1, 1, 1, 1, 1],
    leisure: [1.3, .9, .9, .9, .9, 1, 1.2],
    transit: [.9, 1.1, 1, 1, 1, 1.05, 1],
  };
  const FESTIVAL = { market: 1.6, worship: 1.8, leisure: 1.4, transit: 1.4, road: 1.25, junction: 1.3, rail_crossing: 1.2 };

  function factor(type, hour, dow, festival) {
    const p = (PROFILES[type] || PROFILES.junction)[hour];
    const d = (DAY[type] || [1, 1, 1, 1, 1, 1, 1])[dow];
    const f = festival ? (FESTIVAL[type] || 1.1) : 1;
    return p * d * f;
  }

  // OpenStreetMap categories → [profile type, base weight]
  const OSM_CODES = {
    s: ["market", 0.05],        // any shop
    m: ["market", 0.55],        // marketplace
    c: ["school", 0.30],        // school
    u: ["school", 0.35],        // college / university
    h: ["hospital", 0.45],      // hospital
    k: ["hospital", 0.10],      // clinic / doctors / pharmacy
    b: ["transit", 0.55],       // bus station
    r: ["transit", 0.70],       // railway station
    x: ["rail_crossing", 0.55], // level crossing (gumti)
    t: ["junction", 0.25],      // traffic signals
    w: ["worship", 0.10],       // place of worship
    o: ["office", 0.10],        // government / office
    l: ["leisure", 0.20],       // cinema / mall / restaurant cluster
    n: ["road", 0.035],         // point along a main road
  };

  // ---------- state ----------
  let hotspots = load(LS.hotspots, null) || structuredClone(window.SEED_HOTSPOTS);
  let observations = load(LS.obs, []);
  let osmPoints = (load(LS.osm, null) || {}).points || [];
  let live = {}; // hotspot id -> { source, congestion, ratio, text, confidence, at } (Google)
  let mode = null; // "log" | "edit" | null
  let lastPoints = [];

  // ---------- map ----------
  const map = L.map("map", { zoomControl: true }).setView(CFG.center, CFG.zoom);
  const osmBase = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
  let googleBase = null; // Google's own map, used when a Google key is set

  const heat = L.heatLayer([], {
    radius: 26, blur: 22, maxZoom: 13, max: 1.2, minOpacity: 0,
    gradient: { 0.0: "#2e9d5b", 0.45: "#2e9d5b", 0.65: "#f2c94c", 0.82: "#f2994a", 1.0: "#d1495b" },
  }).addTo(map);
  const hotspotLayer = L.layerGroup().addTo(map);
  const obsLayer = L.layerGroup().addTo(map);
  const hereLayer = L.layerGroup([], { attribution: "Live traffic lines &copy; HERE" }).addTo(map);
  let spotMarker = null;

  // ---------- UI refs ----------
  const $ = (id) => document.getElementById(id);
  const ui = {
    now: $("nowToggle"), hour: $("hourSlider"), hourLabel: $("hourLabel"), day: $("daySelect"),
    timeControls: $("timeControls"), festival: $("festivalToggle"),
    layerOsm: $("layerOsm"), layerHotspots: $("layerHotspots"), layerObs: $("layerObs"), layerGoogleTraffic: $("layerGoogleTraffic"), layerHere: $("layerHere"),
    spot: $("spotResult"), ranking: $("ranking"), osmStatus: $("osmStatus"), liveStatus: $("liveStatus"),
    logBtn: $("logModeBtn"), editBtn: $("editModeBtn"), hint: $("modeHint"),
    gKey: $("googleKey"), hKey: $("hereKey"), tripSection: $("tripSection"), tripList: $("tripList"),
  };

  function currentTime() {
    if (ui.now.checked) {
      const d = new Date();
      return { hour: d.getHours(), dow: d.getDay(), isNow: true };
    }
    return { hour: +ui.hour.value, dow: +ui.day.value, isNow: false };
  }
  const hourText = (h) => `${((h + 11) % 12) + 1}:00 ${h < 12 ? "AM" : "PM"}`;

  // ---------- heat points ----------
  function buildPoints() {
    const { hour, dow, isNow } = currentTime();
    const fest = ui.festival.checked;
    const pts = [];

    if (ui.layerOsm.checked) {
      for (const [lat, lon, code, mult] of osmPoints) {
        const c = OSM_CODES[code];
        if (!c) continue;
        const v = c[1] * (mult || 1) * factor(c[0], hour, dow, fest);
        if (v > 0.003) pts.push([lat, lon, v]);
      }
    }

    if (ui.layerHotspots.checked) {
      for (const h of hotspots) {
        let v = (h.weight ?? 1) * factor(h.type, hour, dow, fest);
        const lv = live[h.id];
        if (isNow && lv && lv.congestion != null) {
          // blend model with measured slowdown; measured wins when confident
          const w = Math.min(1, lv.confidence ?? 0.5);
          v = v * (1 - w) + (lv.congestion * 1.4) * w;
        }
        pts.push([h.lat, h.lon, v]);
      }
    }

    if (ui.layerObs.checked) {
      const nowMs = Date.now();
      for (const o of observations) {
        const sev = o.severity / 3; // 1..3 -> .33..1
        const oh = new Date(o.t).getHours();
        const diff = Math.min(Math.abs(oh - hour), 24 - Math.abs(oh - hour));
        let v = 0;
        if (diff === 0) v += 0.8 * sev; else if (diff === 1) v += 0.4 * sev;
        if (isNow) {
          const ageH = (nowMs - o.t) / 3.6e6;
          if (ageH >= 0 && ageH < 3) v += 1.2 * sev * Math.exp(-ageH);
        }
        if (v > 0) pts.push([o.lat, o.lon, v]);
      }
    }
    return pts;
  }

  function haversine(aLat, aLon, bLat, bLon) {
    const R = 6371000, toR = Math.PI / 180;
    const dLat = (bLat - aLat) * toR, dLon = (bLon - aLon) * toR;
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * toR) * Math.cos(bLat * toR) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(s));
  }

  // Traffic score 0..1 for an exact point: nearby heat, distance-weighted (sigma 150 m).
  function scoreAt(lat, lon, pts = lastPoints) {
    const sigma = 150, cutoff = 600;
    const dLatMax = cutoff / 111000, dLonMax = cutoff / (111000 * Math.cos(lat * Math.PI / 180));
    let s = 0;
    for (const [pl, pn, v] of pts) {
      if (Math.abs(pl - lat) > dLatMax || Math.abs(pn - lon) > dLonMax) continue;
      const d = haversine(lat, lon, pl, pn);
      if (d < cutoff) s += v * Math.exp(-(d * d) / (2 * sigma * sigma));
    }
    return 1 - Math.exp(-s * 1.2);
  }
  function level(score) {
    if (score < 0.30) return ["Light", "lvl-light"];
    if (score < 0.55) return ["Moderate", "lvl-moderate"];
    if (score < 0.78) return ["Heavy", "lvl-heavy"];
    return ["Very heavy", "lvl-severe"];
  }
  const badge = (score) => { const [t, c] = level(score); return `<span class="badge ${c}">${t}</span>`; };
  const gmapsLink = (lat, lon) => `https://www.google.com/maps/@${lat.toFixed(6)},${lon.toFixed(6)},17z/data=!5m1!1e1`;

  // ---------- render ----------
  function render() {
    const t = currentTime();
    ui.hourLabel.textContent = hourText(t.hour);
    if (t.isNow) { ui.hour.value = t.hour; ui.day.value = t.dow; }
    lastPoints = buildRangePoints();
    heat.setLatLngs(lastPoints);
    renderHotspots();
    renderObservations();
    renderRanking();
    updateLegend();
    if (spotMarker) showSpot(spotMarker.getLatLng().lat, spotMarker.getLatLng().lng, false);
  }

  function hotspotIcon(h) {
    return L.divIcon({ className: "", html: `<div class="hs-pin${h.approx ? " approx" : ""}"></div>`, iconSize: [16, 16], iconAnchor: [8, 8] });
  }

  function renderHotspots() {
    hotspotLayer.clearLayers();
    if (!ui.layerHotspots.checked) return;
    for (const h of hotspots) {
      const m = L.marker([h.lat, h.lon], { icon: hotspotIcon(h), draggable: mode === "edit", title: h.name });
      m.bindTooltip(esc(h.name) + (h.approx ? " (position approx.)" : ""));
      m.bindPopup(() => hotspotPopup(h));
      m.on("dragend", () => {
        const p = m.getLatLng();
        h.lat = +p.lat.toFixed(6); h.lon = +p.lng.toFixed(6); h.approx = false;
        save(LS.hotspots, hotspots);
        render();
      });
      m.addTo(hotspotLayer);
    }
  }

  function hotspotPopup(h) {
    const sc = scoreAt(h.lat, h.lon);
    const el = document.createElement("div");
    el.className = "popup-form";
    el.innerHTML = `
      <strong>${esc(h.name)}</strong><br>
      ${badge(sc)} <span class="small muted">score ${(sc * 100).toFixed(0)}/100 · ${esc(h.type.replace("_", " "))}</span><br>
      ${liveLines(h.lat, h.lon, h)}
      ${h.approx ? `<span class="small" style="color:#b45309">Position is approximate. Use Edit hotspots and drag it.</span><br>` : ""}
      <a href="${gmapsLink(h.lat, h.lon)}" target="_blank" rel="noopener">Open in Google Maps (traffic)</a>`;
    if (mode === "edit") {
      const box = document.createElement("div");
      box.innerHTML = `
        <label>Name <input type="text" value="${esc(h.name)}" data-f="name"></label>
        <label>Type <select data-f="type">${Object.keys(PROFILES).filter((k) => k !== "road").map((k) => `<option ${k === h.type ? "selected" : ""}>${k}</option>`).join("")}</select></label>
        <label>Size <input type="range" min="0.2" max="1.5" step="0.1" value="${h.weight ?? 1}" data-f="weight"></label>
        <div class="btns"><button data-a="save">Save</button><button data-a="find">Find by name</button><button data-a="del">Delete</button></div>`;
      box.addEventListener("click", async (e) => {
        const a = e.target.dataset.a;
        if (!a) return;
        if (a === "save") {
          h.name = box.querySelector('[data-f=name]').value.trim() || h.name;
          h.type = box.querySelector('[data-f=type]').value;
          h.weight = +box.querySelector('[data-f=weight]').value;
        } else if (a === "del") {
          hotspots = hotspots.filter((x) => x !== h);
        } else if (a === "find") {
          const r = await geocode(h.name);
          if (!r.length) { e.target.textContent = "Not found"; return; }
          h.lat = +(+r[0].lat).toFixed(6); h.lon = +(+r[0].lon).toFixed(6); h.approx = false;
          map.setView([h.lat, h.lon], 16);
        }
        save(LS.hotspots, hotspots);
        map.closePopup();
        render();
      });
      el.appendChild(box);
    }
    return el;
  }

  function renderObservations() {
    obsLayer.clearLayers();
    if (!ui.layerObs.checked) return;
    const labels = ["", "Light", "Moderate", "Heavy jam"];
    for (const o of observations) {
      const m = L.marker([o.lat, o.lon], { icon: L.divIcon({ className: "", html: '<div class="obs-pin"></div>', iconSize: [12, 12], iconAnchor: [6, 6] }) });
      const el = document.createElement("div");
      el.innerHTML = `<strong>${labels[o.severity]}</strong><br><span class="small">${new Date(o.t).toLocaleString()}</span>${o.note ? `<br>${esc(o.note)}` : ""}<div class="btns"><button>Delete</button></div>`;
      el.querySelector("button").onclick = () => {
        observations = observations.filter((x) => x !== o);
        save(LS.obs, observations);
        map.closePopup();
        render();
      };
      m.bindPopup(el);
      m.addTo(obsLayer);
    }
  }

  function renderRanking() {
    const rows = hotspots.map((h) => ({ h, s: scoreAt(h.lat, h.lon) })).sort((a, b) => b.s - a.s);
    ui.ranking.innerHTML = "";
    for (const { h, s } of rows) {
      const li = document.createElement("li");
      li.innerHTML = `${esc(h.name)} ${badge(s)}`;
      li.onclick = () => { map.setView([h.lat, h.lon], 16); showSpot(h.lat, h.lon, true); };
      ui.ranking.appendChild(li);
    }
  }

  function showSpot(lat, lon, move = true) {
    const sc = scoreAt(lat, lon);
    const { hour, isNow } = currentTime();
    // nearest hotspot & strongest contributors give the "why"
    const near = hotspots.map((h) => ({ h, d: haversine(lat, lon, h.lat, h.lon) })).sort((a, b) => a.d - b.d)[0];
    const peak = Array.from({ length: 24 }, (_, hr) => hr)
      .map((hr) => ({ hr, s: scoreAtHour(lat, lon, hr) }))
      .sort((a, b) => b.s - a.s)[0];
    ui.spot.innerHTML = `
      <div class="spot-big">${badge(sc)} ${(sc * 100).toFixed(0)}<span class="small muted">/100</span></div>
      <div class="small">${isNow ? "Now" : hourText(hour)} at ${lat.toFixed(5)}, ${lon.toFixed(5)}</div>
      ${near ? `<div class="small">Nearest hotspot: ${esc(near.h.name)} (${near.d < 1000 ? Math.round(near.d) + " m" : (near.d / 1000).toFixed(1) + " km"})</div>` : ""}
      <div class="small">Usually worst around ${hourText(peak.hr)} today</div>
      ${isNow ? liveLines(lat, lon, near && near.d < 600 ? near.h : null) : ""}
      <div class="small"><a href="${gmapsLink(lat, lon)}" target="_blank" rel="noopener">Cross-check in Google Maps traffic</a></div>`;
    if (spotMarker) spotMarker.setLatLng([lat, lon]);
    else spotMarker = L.circleMarker([lat, lon], { radius: 7, color: "#111", weight: 2, fillColor: "#fff", fillOpacity: 1 }).addTo(map);
    if (move) {
      if (typeof openSheet === "function") openSheet();
      document.getElementById("spotSection").scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  // Score at a given hour (same day), used for "usually worst around".
  function scoreAtHour(lat, lon, hr) {
    const saveNow = ui.now.checked, saveHour = ui.hour.value;
    const { dow } = currentTime();
    ui.now.checked = false; ui.hour.value = hr; const saveDay = ui.day.value; ui.day.value = dow;
    const s = scoreAt(lat, lon, buildPoints());
    ui.now.checked = saveNow; ui.hour.value = saveHour; ui.day.value = saveDay;
    return s;
  }

  // ---------- modes ----------
  function setMode(m) {
    mode = mode === m ? null : m;
    ui.logBtn.classList.toggle("active", mode === "log");
    ui.editBtn.classList.toggle("active", mode === "edit");
    ui.hint.textContent = mode === "log" ? "Click the map where you saw traffic, then choose how bad."
      : mode === "edit" ? "Drag hotspot pins to fix positions. Click a pin to rename or delete. Click empty map to add a hotspot."
      : "";
    map.getContainer().style.cursor = mode ? "crosshair" : "";
    renderHotspots();
  }
  ui.logBtn.onclick = () => setMode("log");
  ui.editBtn.onclick = () => setMode("edit");

  map.on("click", (e) => {
    const { lat, lng } = e.latlng;
    if (mode === "log") return logPopup(lat, lng);
    if (mode === "edit") return addHotspotPopup(lat, lng);
    showSpot(lat, lng);
  });

  function logPopup(lat, lon) {
    const el = document.createElement("div");
    el.className = "popup-form";
    el.innerHTML = `<strong>How is traffic here?</strong>
      <label>Note (optional) <input type="text" placeholder="e.g. gumti closed, train passing"></label>
      <div class="btns"><button data-s="1">Light</button><button data-s="2">Moderate</button><button data-s="3">Heavy jam</button></div>`;
    el.addEventListener("click", (e) => {
      const s = +e.target.dataset.s;
      if (!s) return;
      observations.push({ lat: +lat.toFixed(6), lon: +lon.toFixed(6), severity: s, t: Date.now(), note: el.querySelector("input").value.trim() });
      save(LS.obs, observations);
      map.closePopup();
      render();
    });
    L.popup().setLatLng([lat, lon]).setContent(el).openOn(map);
  }

  function addHotspotPopup(lat, lon) {
    const el = document.createElement("div");
    el.className = "popup-form";
    el.innerHTML = `<strong>New hotspot</strong>
      <label>Name <input type="text" placeholder="e.g. Mirzapur Chowk"></label>
      <label>Type <select>${Object.keys(PROFILES).filter((k) => k !== "road").map((k) => `<option>${k}</option>`).join("")}</select></label>
      <div class="btns"><button>Add</button></div>`;
    el.querySelector("button").onclick = () => {
      const name = el.querySelector("input").value.trim();
      if (!name) return el.querySelector("input").focus();
      hotspots.push({ id: "h" + Date.now(), name, type: el.querySelector("select").value, lat: +lat.toFixed(6), lon: +lon.toFixed(6), weight: 0.8 });
      save(LS.hotspots, hotspots);
      map.closePopup();
      render();
    };
    L.popup().setLatLng([lat, lon]).setContent(el).openOn(map);
  }

  // ---------- OpenStreetMap via Overpass ----------
  function overpassQuery() {
    const [s, w, n, e] = CFG.bbox;
    const bb = `(${s},${w},${n},${e})`;
    return `[out:json][timeout:90];
(
  nwr["shop"]${bb};
  nwr["amenity"~"^(marketplace|school|college|university|hospital|clinic|doctors|pharmacy|bus_station|place_of_worship|cinema|townhall|courthouse|bank|restaurant|fast_food)$"]${bb};
  nwr["public_transport"="station"]${bb};
  nwr["railway"~"^(station|halt|level_crossing)$"]${bb};
  node["highway"="traffic_signals"]${bb};
  nwr["office"="government"]${bb};
  nwr["shop"="mall"]${bb};
  way["highway"~"^(trunk|primary|secondary|tertiary)$"]${bb};
);
out geom qt;`;
  }

  function classify(tags = {}) {
    const a = tags.amenity, r = tags.railway, hw = tags.highway;
    if (r === "level_crossing") return "x";
    if (r === "station" || r === "halt" || tags.public_transport === "station") return "r";
    if (a === "bus_station") return "b";
    if (a === "marketplace") return "m";
    if (a === "school") return "c";
    if (a === "college" || a === "university") return "u";
    if (a === "hospital") return "h";
    if (a === "clinic" || a === "doctors" || a === "pharmacy") return "k";
    if (a === "place_of_worship") return "w";
    if (a === "cinema" || tags.shop === "mall" || a === "restaurant" || a === "fast_food") return "l";
    if (a === "townhall" || a === "courthouse" || a === "bank" || tags.office === "government") return "o";
    if (hw === "traffic_signals") return "t";
    if (tags.shop) return "s";
    return null;
  }

  function processOsm(json) {
    const out = [];
    const r5 = (x) => Math.round(x * 1e5) / 1e5;
    for (const el of json.elements || []) {
      const tags = el.tags || {};
      if (el.type === "way" && /^(trunk|primary|secondary|tertiary)$/.test(tags.highway || "") && el.geometry) {
        // sample a point roughly every ~60 m along main roads
        const g = el.geometry;
        const roadW = { trunk: 1.6, primary: 1.4, secondary: 1.1, tertiary: 0.8 }[tags.highway];
        let acc = 0;
        for (let i = 1; i < g.length; i++) {
          acc += haversine(g[i - 1].lat, g[i - 1].lon, g[i].lat, g[i].lon);
          if (acc >= 60 || i === g.length - 1) { acc = 0; out.push([r5(g[i].lat), r5(g[i].lon), "n", roadW]); }
        }
        continue;
      }
      const code = classify(tags);
      if (!code) continue;
      let lat = el.lat, lon = el.lon;
      if (lat == null && el.bounds) { lat = (el.bounds.minlat + el.bounds.maxlat) / 2; lon = (el.bounds.minlon + el.bounds.maxlon) / 2; }
      if (lat == null && el.geometry && el.geometry.length) {
        lat = el.geometry.reduce((s, p) => s + p.lat, 0) / el.geometry.length;
        lon = el.geometry.reduce((s, p) => s + p.lon, 0) / el.geometry.length;
      }
      if (lat == null) continue;
      out.push([r5(lat), r5(lon), code]);
    }
    return out; // road samples carry a 4th value: road-class multiplier
  }

  async function fetchOsm(force = false) {
    const cached = load(LS.osm, null);
    const fresh = cached && (Date.now() - cached.at) / 864e5 < OSM_MAX_AGE_DAYS;
    if (!force && fresh && cached.points?.length) {
      osmPoints = cached.points;
      ui.osmStatus.textContent = `OSM data: ${summary(osmPoints)} (saved ${new Date(cached.at).toLocaleDateString()})`;
      return;
    }
    ui.osmStatus.textContent = "Loading OpenStreetMap data for Darbhanga (can take up to a minute)…";
    for (const url of (force ? OVERPASS_URLS : []).concat(["osm-snapshot.json"])) {
      try {
        const res = await fetch(url, url.endsWith(".json") ? undefined : { method: "POST", body: "data=" + encodeURIComponent(overpassQuery()), headers: { "Content-Type": "application/x-www-form-urlencoded" } });
        if (!res.ok) throw new Error("HTTP " + res.status);
        osmPoints = processOsm(await res.json());
        if (!save(LS.osm, { at: Date.now(), points: osmPoints })) console.warn("OSM data too big to cache; will reload next time");
        ui.osmStatus.textContent = `OSM data: ${summary(osmPoints)} (just loaded)`;
        render();
        return;
      } catch (e) {
        console.warn("Overpass failed at", url, e);
      }
    }
    ui.osmStatus.textContent = cached?.points?.length
      ? `Could not refresh OSM data; using saved copy (${summary(cached.points)}).`
      : "Could not load OpenStreetMap data (no internet or server busy). The map still works with hotspots only. Try Reload OSM data later.";
  }
  function summary(points) {
    const n = { s: 0, x: 0, c: 0, n: 0 };
    for (const p of points) if (p[2] in n) n[p[2]]++;
    return `${points.length} points: ${n.s} shops, ${n.x} level crossings, ${n.c} schools, ${n.n} road samples`;
  }

  // ---------- live traffic: Google (main) + HERE (second opinion) ----------
  // Google: live trip times on short routes between nearby hotspots (Routes API,
  // "Compute Routes Pro", 35,000 free a month in India). Google's rules say its
  // data must be shown on a Google map, so with a Google key the base map
  // switches to Google's own map tiles (Map Tiles API), which can also draw
  // Google's live traffic colours.
  // HERE: one request returns a 0-10 jam score for every main road in town
  // (Traffic API v7, free plan 1,000 requests a day). HERE's rules don't allow
  // mixing its data into other data, so its lines are shown as their own layer
  // and never blended into the heat score.
  const GOOGLE_DAILY_CAP = 900;   // ~27,000 a month, under the 35,000 free
  const HERE_DAILY_CAP = 800;     // under HERE's 1,000 a day
  const GOOGLE_EVERY_MIN = 15, HERE_EVERY_MIN = 10;
  const googleKey = () => localStorage.getItem(LS.gkey) || "";
  const hereKey = () => localStorage.getItem(LS.hkey) || "";
  ui.gKey.value = googleKey();
  ui.hKey.value = hereKey();
  localStorage.removeItem("dbg.tomtomKey"); // TomTom removed: no live data for Darbhanga

  // Count requests per day so we never leave the free allowance.
  function spend(which, n) {
    const today = new Date().toDateString();
    const u = load(LS.usage, {});
    const e = u[which]?.day === today ? u[which] : { day: today, n: 0 };
    const cap = which === "google" ? GOOGLE_DAILY_CAP : HERE_DAILY_CAP;
    if (e.n + n > cap) return false;
    e.n += n; u[which] = e; save(LS.usage, u);
    return true;
  }
  const usedToday = (which) => { const e = load(LS.usage, {})[which]; return e?.day === new Date().toDateString() ? e.n : 0; };

  // ----- Google base map (Map Tiles API) -----
  let googleSession = null; // { token, expiry, traffic }
  async function googleSessionFor(traffic) {
    if (googleSession && googleSession.traffic === traffic && googleSession.expiry * 1000 > Date.now() + 60e3 && !traffic) return googleSession;
    const res = await fetch(`https://tile.googleapis.com/v1/createSession?key=${encodeURIComponent(googleKey())}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mapType: "roadmap", language: "en-IN", region: "IN", ...(traffic ? { layerTypes: ["layerTraffic"] } : {}) }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error?.message || "HTTP " + res.status);
    googleSession = { token: j.session, expiry: +j.expiry, traffic };
    return googleSession;
  }
  async function setupBase() {
    refreshLive.t = Date.now();
    const wantGoogle = !!googleKey();
    if (!wantGoogle) {
      if (googleBase) { map.removeLayer(googleBase); googleBase = null; }
      if (!map.hasLayer(osmBase)) osmBase.addTo(map).bringToBack();
      return;
    }
    try {
      const s = await googleSessionFor(ui.layerGoogleTraffic.checked);
      const url = `https://tile.googleapis.com/v1/2dtiles/{z}/{x}/{y}?session=${s.token}&key=${encodeURIComponent(googleKey())}`;
      if (googleBase) googleBase.setUrl(url);
      else {
        googleBase = L.tileLayer(url, { maxZoom: 20, attribution: '<span class="g-attr">Google</span> <span id="gCopy">Map data &copy; Google</span>' });
        googleBase.addTo(map).bringToBack();
        updateGoogleCopyright();
      }
      if (map.hasLayer(osmBase)) map.removeLayer(osmBase);
    } catch (e) {
      console.warn("Google map tiles", e);
      if (googleBase) { map.removeLayer(googleBase); googleBase = null; }
      if (!map.hasLayer(osmBase)) osmBase.addTo(map).bringToBack();
      ui.liveStatus.textContent = "Google map tiles failed: " + e.message + " (is Map Tiles API enabled for this key?)";
    }
  }
  // Google requires its current copyright text on the map.
  let copyTimer = null;
  function updateGoogleCopyright() {
    clearTimeout(copyTimer);
    copyTimer = setTimeout(async () => {
      if (!googleBase || !googleSession) return;
      const b = map.getBounds();
      try {
        const r = await fetch(`https://tile.googleapis.com/tile/v1/viewport?session=${googleSession.token}&key=${encodeURIComponent(googleKey())}&zoom=${map.getZoom()}&north=${b.getNorth()}&south=${b.getSouth()}&east=${b.getEast()}&west=${b.getWest()}`);
        const j = await r.json();
        const el = document.getElementById("gCopy");
        if (el && j.copyright) el.textContent = j.copyright;
      } catch { /* keep default text */ }
    }, 800);
  }
  map.on("moveend", updateGoogleCopyright);

  // ----- Google live trip times (Routes API) -----
  // Short trips between each hotspot and its 2 nearest neighbours (within 3.5 km).
  function corridors() {
    const pairs = new Map();
    for (const a of hotspots) {
      hotspots.filter((b) => b !== a)
        .map((b) => ({ b, d: haversine(a.lat, a.lon, b.lat, b.lon) }))
        .filter((x) => x.d > 150 && x.d < 3500)
        .sort((x, y) => x.d - y.d).slice(0, 2)
        .forEach(({ b }) => { const k = [a.id, b.id].sort().join("|"); if (!pairs.has(k)) pairs.set(k, [a, b]); });
    }
    return [...pairs.values()].slice(0, 14);
  }
  let trips = []; // { a, b, now, normal, ratio, at }
  const secs = (s) => parseFloat(String(s || "0").replace("s", "")) || 0;
  async function googleTrip(a, b) {
    const res = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": googleKey(), "X-Goog-FieldMask": "routes.duration,routes.staticDuration,routes.distanceMeters" },
      body: JSON.stringify({
        origin: { location: { latLng: { latitude: a.lat, longitude: a.lon } } },
        destination: { location: { latLng: { latitude: b.lat, longitude: b.lon } } },
        travelMode: "DRIVE", routingPreference: "TRAFFIC_AWARE", languageCode: "en-IN", regionCode: "IN",
      }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error?.message || "HTTP " + res.status);
    const r = j.routes?.[0];
    if (!r) return null;
    const now = secs(r.duration), normal = secs(r.staticDuration);
    return now && normal ? { a, b, now, normal, ratio: now / normal, meters: r.distanceMeters, at: Date.now() } : null;
  }
  async function fetchGoogle() {
    if (!googleKey()) return "";
    const h = new Date().getHours();
    if (h < 6 || h >= 23) return "Google: paused at night to save free calls.";
    const list = corridors();
    const jobs = list.flatMap(([a, b]) => [[a, b], [b, a]]);
    if (!spend("google", jobs.length)) return `Google: daily safety limit reached (${usedToday("google")} calls today).`;
    const got = [];
    let failed = 0, lastErr = "";
    for (const [a, b] of jobs) {
      try { const t = await googleTrip(a, b); if (t) got.push(t); } catch (e) { failed++; lastErr = e.message; }
    }
    if (!got.length) return `Google: no data (${lastErr || "no routes"}). Is Routes API enabled for this key?`;
    trips = got;
    // Each hotspot takes the worst slowdown among trips starting or ending there.
    for (const hs of hotspots) {
      const mine = trips.filter((t) => t.a === hs || t.b === hs);
      if (!mine.length) continue;
      const worst = mine.reduce((m, t) => (t.ratio > m.ratio ? t : m));
      live[hs.id] = {
        source: "Google", ratio: worst.ratio, at: Date.now(), confidence: 0.8,
        congestion: Math.max(0, Math.min(1, (worst.ratio - 1.05) / 0.9)),
        text: `${worst.a.name} → ${worst.b.name}: ${mins(worst.now)} now, ${mins(worst.normal)} on clear roads`,
      };
    }
    renderTrips();
    return `Google: ${got.length} live trips${failed ? `, ${failed} failed` : ""} (${usedToday("google")} of ${GOOGLE_DAILY_CAP} calls today)`;
  }
  const mins = (s) => s < 90 ? `${Math.round(s)} s` : `${Math.round(s / 60)} min`;
  function renderTrips() {
    ui.tripSection.hidden = !trips.length;
    ui.tripList.innerHTML = "";
    for (const t of [...trips].sort((x, y) => y.ratio - x.ratio)) {
      const c = Math.max(0, Math.min(1, (t.ratio - 1.05) / 0.9));
      const li = document.createElement("li");
      li.innerHTML = `<span class="tr-name">${esc(t.a.name)} → ${esc(t.b.name)}</span><span class="tr-time">${mins(t.now)} <span class="muted small">/ ${mins(t.normal)}</span> ${badge(0.2 + c * 0.7)}</span>`;
      li.onclick = () => map.fitBounds([[t.a.lat, t.a.lon], [t.b.lat, t.b.lon]], { padding: [40, 40] });
      ui.tripList.appendChild(li);
    }
  }

  // ----- HERE live jam lines (Traffic API v7) -----
  let hereFlow = []; // { pts: [[lat,lon],...], jam, speed, free, name }
  const jamColor = (j) => j >= 10 ? "#111" : j >= 8 ? "#8b1a2b" : j >= 6 ? "#d1495b" : j >= 4 ? "#f2994a" : j >= 2 ? "#f2c94c" : "#2e9d5b";
  const jamText = (j) => j >= 10 ? "closed" : j >= 8 ? "queuing" : j >= 6 ? "heavy" : j >= 4 ? "slow" : j >= 2 ? "a little slow" : "free flowing";
  async function fetchHere() {
    if (!hereKey()) return "";
    if (!spend("here", 1)) return `HERE: daily safety limit reached.`;
    const [s, w, n, e] = CFG.bbox;
    try {
      const res = await fetch(`https://data.traffic.hereapi.com/v7/flow?in=bbox:${w},${s},${e},${n}&locationReferencing=shape&apiKey=${encodeURIComponent(hereKey())}`);
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error_description || j.title || "HTTP " + res.status);
      hereFlow = (j.results || []).map((r) => ({
        pts: (r.location?.shape?.links || []).map((l) => (l.points || []).map((p) => [p.lat, p.lng])),
        jam: r.currentFlow?.jamFactor ?? 0, speed: r.currentFlow?.speed, free: r.currentFlow?.freeFlow,
        name: r.location?.description || "",
      })).filter((r) => r.pts.length);
      drawHere();
      const slow = hereFlow.filter((r) => r.jam >= 4).length;
      return `HERE: ${hereFlow.length} road stretches, ${slow} slow or jammed`;
    } catch (err) {
      console.warn("HERE", err);
      return "HERE: no data (" + err.message + ")";
    }
  }
  function drawHere() {
    hereLayer.clearLayers();
    if (!ui.layerHere.checked) return;
    for (const r of [...hereFlow].sort((a, b) => a.jam - b.jam)) {
      const line = L.polyline(r.pts, { color: jamColor(r.jam), weight: r.jam >= 4 ? 5 : 3, opacity: 0.85 });
      line.bindTooltip(`${esc(r.name || "Road")}: ${jamText(r.jam)} (jam ${r.jam.toFixed(1)}/10)${r.speed ? `, ${Math.round(r.speed * 3.6)} km/h` : ""} · HERE`);
      line.addTo(hereLayer);
    }
  }
  // Nearest HERE reading to a point (within 150 m), shown next to our score, never mixed in.
  function hereAt(lat, lon) {
    let best = null, bd = 150;
    for (const r of hereFlow) for (const seg of r.pts) for (const [pl, pn] of seg) {
      if (Math.abs(pl - lat) > 0.002 || Math.abs(pn - lon) > 0.002) continue;
      const d = haversine(lat, lon, pl, pn);
      if (d < bd) { bd = d; best = r; }
    }
    return best;
  }
  function liveLines(lat, lon, h) {
    const out = [];
    const lv = h && live[h.id];
    if (lv) out.push(`<div class="live-line">Google live: ${esc(lv.text)}</div>`);
    const hr = hereAt(lat, lon);
    if (hr) out.push(`<div class="live-line">HERE live: ${jamText(hr.jam)} (jam ${hr.jam.toFixed(1)}/10)${hr.speed ? `, ${Math.round(hr.speed * 3.6)} km/h now vs ${Math.round((hr.free || 0) * 3.6)} normal` : ""}</div>`);
    return out.join("");
  }

  let liveBusy = false;
  async function refreshLive(force = false) {
    if (liveBusy || (!force && document.hidden)) return;
    if (!googleKey() && !hereKey()) { ui.liveStatus.textContent = "No live keys yet: heat is the model plus your logs only."; return; }
    liveBusy = true;
    try {
      const parts = [];
      const now = Date.now();
      if (force || now - (refreshLive.g || 0) >= GOOGLE_EVERY_MIN * 6e4) { refreshLive.g = now; parts.push(await fetchGoogle()); }
      if (force || now - (refreshLive.h || 0) >= HERE_EVERY_MIN * 6e4) { refreshLive.h = now; parts.push(await fetchHere()); }
      // fresh Google traffic colours every 5 minutes
      if (googleKey() && ui.layerGoogleTraffic.checked && now - (refreshLive.t || 0) >= 5 * 6e4) { refreshLive.t = now; await setupBase(); }
      const msg = parts.filter(Boolean).join(" · ");
      if (msg) ui.liveStatus.textContent = `${msg} (${new Date().toLocaleTimeString()})`;
      render();
    } finally { liveBusy = false; }
  }
  $("saveKeyBtn").onclick = async () => {
    localStorage.setItem(LS.gkey, ui.gKey.value.trim());
    localStorage.setItem(LS.hkey, ui.hKey.value.trim());
    googleSession = null; trips = []; hereFlow = []; live = {};
    hereLayer.clearLayers(); renderTrips();
    ui.liveStatus.textContent = "Keys saved. Fetching live data…";
    await setupBase();
    refreshLive(true);
  };

  // ---------- search (Nominatim, free, 1 request/second fair use) ----------
  async function geocode(q) {
    const [s, w, n, e] = CFG.bbox;
    const u = `https://nominatim.openstreetmap.org/search?format=json&limit=6&countrycodes=in&viewbox=${w - 0.05},${n + 0.05},${e + 0.05},${s - 0.05}&bounded=1&q=${encodeURIComponent(q)}`;
    try { const r = await fetch(u, { headers: { "Accept-Language": "en" } }); return r.ok ? await r.json() : []; }
    catch { return []; }
  }
  $("searchForm").onsubmit = async (e) => {
    e.preventDefault();
    const q = $("searchInput").value.trim();
    const list = $("searchResults");
    if (!q) return;
    list.innerHTML = "<li class='muted'>Searching…</li>";
    const res = await geocode(q);
    list.innerHTML = res.length ? "" : "<li class='muted'>No match inside Darbhanga. Try another spelling.</li>";
    for (const r of res) {
      const li = document.createElement("li");
      li.textContent = r.display_name.split(",").slice(0, 3).join(",");
      li.onclick = () => { const la = +r.lat, lo = +r.lon; map.setView([la, lo], 17); showSpot(la, lo); list.innerHTML = ""; };
      list.appendChild(li);
    }
  };

  // ---------- export / import ----------
  $("exportBtn").onclick = () => {
    const blob = new Blob([JSON.stringify({ app: "darbhanga-heatmap", version: 1, exportedAt: new Date().toISOString(), hotspots, observations }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `darbhanga-heatmap-data-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $("importFile").onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (Array.isArray(d.hotspots)) hotspots = d.hotspots;
      if (Array.isArray(d.observations)) {
        const seen = new Set(observations.map((o) => o.t + ":" + o.lat + ":" + o.lon));
        for (const o of d.observations) if (!seen.has(o.t + ":" + o.lat + ":" + o.lon)) observations.push(o);
      }
      save(LS.hotspots, hotspots); save(LS.obs, observations);
      ui.hint.textContent = `Imported ${d.hotspots?.length ?? 0} hotspots and ${d.observations?.length ?? 0} observations.`;
      render();
    } catch (err) { ui.hint.textContent = "That file could not be read: " + err.message; }
    e.target.value = "";
  };
  $("resetHotspotsBtn").onclick = () => {
    hotspots = structuredClone(window.SEED_HOTSPOTS);
    save(LS.hotspots, hotspots);
    render();
  };
  $("refreshOsmBtn").onclick = () => fetchOsm(true);

  // ---------- controls ----------
  ui.now.onchange = () => { ui.timeControls.classList.toggle("disabled", ui.now.checked); render(); };
  ui.hour.oninput = render;
  ui.day.onchange = render;
  ui.festival.onchange = render;
  ui.layerOsm.onchange = render;
  ui.layerHotspots.onchange = render;
  ui.layerObs.onchange = render;
  ui.layerGoogleTraffic.onchange = () => {
    if (ui.layerGoogleTraffic.checked && !googleKey()) {
      ui.liveStatus.textContent = "Paste your Google key under Data & settings first.";
      document.querySelector("details").open = true;
    }
    setupBase();
  };
  ui.layerHere.onchange = () => {
    if (ui.layerHere.checked && !hereKey()) {
      ui.liveStatus.textContent = "Paste your free HERE key under Data & settings first.";
      document.querySelector("details").open = true;
    }
    drawHere();
  };

  // ---------- phone: bottom sheet + locate me ----------
  const panel = $("panel");
  const isPhone = () => window.matchMedia("(max-width: 760px)").matches;
  $("sheetHandle").onclick = () => {
    if (panel.classList.contains("collapsed")) panel.classList.remove("collapsed");
    else if (panel.classList.contains("expanded")) { panel.classList.remove("expanded"); panel.classList.add("collapsed"); }
    else panel.classList.add("expanded");
    setTimeout(() => map.invalidateSize(), 300);
  };
  if (isPhone()) panel.classList.add("collapsed");
  function openSheet() { if (isPhone() && panel.classList.contains("collapsed")) panel.classList.remove("collapsed"); }

  let meMarker = null;
  const Locate = L.Control.extend({
    options: { position: "topleft" },
    onAdd() {
      const b = L.DomUtil.create("a", "leaflet-bar locate-btn");
      b.href = "#"; b.title = "Show my location"; b.innerHTML = "&#9678;";
      L.DomEvent.on(b, "click", (e) => { L.DomEvent.stop(e); if (myPos) { map.setView(myPos, 16); showSpot(myPos[0], myPos[1]); } else { followed = false; setLive(); } });
      return b;
    },
  });
  map.addControl(new Locate());
  function locateMe() {
    if (!navigator.geolocation) { ui.hint.textContent = "This browser can't share location."; return; }
    ui.hint.textContent = "Finding you…";
    navigator.geolocation.getCurrentPosition((pos) => {
      const { latitude: la, longitude: lo } = pos.coords;
      ui.hint.textContent = "";
      if (meMarker) meMarker.setLatLng([la, lo]);
      else meMarker = L.marker([la, lo], { icon: L.divIcon({ className: "", html: '<div class="me-dot"></div>', iconSize: [16, 16], iconAnchor: [8, 8] }), zIndexOffset: 1000 }).addTo(map);
      map.setView([la, lo], 16);
      showSpot(la, lo);
    }, (err) => {
      ui.hint.textContent = "Location not available: " + err.message + ". On iPhone: Settings > Privacy > Location Services > Safari Websites.";
      openSheet();
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  }

  // ---------- time modes, live mode, legend, onboarding, auto-update ----------
  const APP_VERSION = "5";
  const PRESETS = { morning: [7, 11, "Morning"], afternoon: [12, 16, "Afternoon"], evening: [17, 21, "Evening"], night: [22, 5, "Night"] };
  let range = null; // { from, to, label } when previewing a time range
  let liveWatch = null, meAcc = null, myPos = null, followed = false, geoMsg = "";
  const hoursIn = (a, b) => { const out = []; for (let h = a; ; h = (h + 1) % 24) { out.push(h); if (h === b || out.length >= 24) break; } return out; };

  // Average heat over every hour in the chosen range.
  function buildRangePoints() {
    if (!range || ui.now.checked) return buildPoints();
    const hrs = hoursIn(range.from, range.to), acc = new Map(), keep = ui.hour.value;
    for (const h of hrs) {
      ui.hour.value = h;
      for (const [la, lo, v] of buildPoints()) { const k = la + "," + lo, e = acc.get(k); if (e) e[2] += v; else acc.set(k, [la, lo, v]); }
    }
    ui.hour.value = keep;
    return [...acc.values()].map((p) => [p[0], p[1], p[2] / hrs.length]);
  }

  function setLive() {
    range = null; ui.now.checked = true; ui.timeControls.classList.add("disabled");
    startGeo(); render();
  }
  function setPreset(key) {
    const [from, to, label] = PRESETS[key];
    range = { from, to, label }; ui.now.checked = false; ui.hour.value = from; ui.day.value = new Date().getDay();
    ui.timeControls.classList.remove("disabled"); syncRangeInputs(); render();
  }
  function startGeo() {
    if (liveWatch != null || !navigator.geolocation) return;
    liveWatch = navigator.geolocation.watchPosition((pos) => {
      const { latitude: la, longitude: lo, accuracy } = pos.coords;
      myPos = [la, lo]; geoMsg = "";
      if (meMarker) meMarker.setLatLng(myPos);
      else meMarker = L.marker(myPos, { icon: L.divIcon({ className: "", html: '<div class="me-dot"></div>', iconSize: [16, 16], iconAnchor: [8, 8] }), zIndexOffset: 1000 }).addTo(map);
      if (meAcc) meAcc.setLatLng(myPos).setRadius(accuracy);
      else meAcc = L.circle(myPos, { radius: accuracy, color: "#2563eb", weight: 1, fillOpacity: 0.08, interactive: false }).addTo(map);
      if (!followed) { followed = true; map.setView(myPos, 16); }
      updateLegend();
    }, (err) => {
      navigator.geolocation.clearWatch(liveWatch); liveWatch = null; myPos = null;
      geoMsg = "Location is off (" + err.message + "). iPhone: Settings > Privacy > Location Services > Safari Websites > While Using.";
      updateLegend();
    }, { enableHighAccuracy: true, maximumAge: 15000, timeout: 30000 });
  }

  // custom range pickers (always usable)
  const rangeBox = document.createElement("div");
  rangeBox.className = "range-box";
  const hourOpts = Array.from({ length: 24 }, (_, h) => `<option value="${h}">${hourText(h)}</option>`).join("");
  rangeBox.innerHTML = `<label>Custom range from <select id="rFrom">${hourOpts}</select></label><label>to <select id="rTo">${hourOpts}</select></label>`;
  ui.timeControls.after(rangeBox);
  const rFrom = $("rFrom"), rTo = $("rTo");
  rFrom.value = 17; rTo.value = 20;
  function syncRangeInputs() { if (range) { rFrom.value = range.from; rTo.value = range.to; } }
  const onRange = () => { range = { from: +rFrom.value, to: +rTo.value, label: "Custom" }; ui.now.checked = false; ui.hour.value = range.from; ui.timeControls.classList.remove("disabled"); render(); };
  rFrom.onchange = onRange; rTo.onchange = onRange;
  ui.hour.oninput = () => { range = null; render(); };
  ui.now.onchange = () => { if (ui.now.checked) setLive(); else { ui.timeControls.classList.remove("disabled"); render(); } };

  const Legend = L.Control.extend({
    options: { position: "topright" },
    onAdd() {
      const d = L.DomUtil.create("div", "map-legend");
      d.innerHTML = `<div class="ml-title"><span id="mlMode"></span><button type="button" class="ml-help" data-a="help" aria-label="Help">?</button></div>
        <div class="ml-bar"></div><div class="ml-scale"><span>Light</span><span>Heavy</span></div>
        <div class="ml-chips"><button type="button" data-a="live">Live</button>${Object.entries(PRESETS).map(([k, p]) => `<button type="button" data-a="${k}">${p[2]}</button>`).join("")}<button type="button" data-a="custom">Custom</button></div>
        <div class="ml-note" id="mlMe"></div>`;
      L.DomEvent.disableClickPropagation(d);
      L.DomEvent.disableScrollPropagation(d);
      d.addEventListener("click", (e) => {
        const a = e.target.dataset.a;
        if (!a) return;
        if (a === "live") setLive();
        else if (a === "help") showOnboarding();
        else if (a === "custom") { openSheet(); if (isPhone()) panel.classList.add("expanded"); rangeBox.scrollIntoView({ behavior: "smooth", block: "center" }); }
        else setPreset(a);
      });
      return d;
    },
  });
  map.addControl(new Legend());

  function updateLegend() {
    const m = document.getElementById("mlMode");
    if (!m) return;
    const t = currentTime();
    m.textContent = t.isNow ? `Live · ${hourText(t.hour)}`
      : range ? `${range.label} · ${hourText(range.from)} to ${hourText((range.to + 1) % 24)}`
      : `Preview · ${hourText(t.hour)}`;
    const presetKey = range && Object.keys(PRESETS).find((k) => PRESETS[k][2] === range.label);
    document.querySelectorAll(".ml-chips button").forEach((b) => b.classList.toggle("on",
      t.isNow ? b.dataset.a === "live" : !!range && (b.dataset.a === presetKey || (range.label === "Custom" && b.dataset.a === "custom"))));
    const me = document.getElementById("mlMe");
    if (t.isNow && myPos) { const s = scoreAt(myPos[0], myPos[1]); me.innerHTML = `Where you are: ${badge(s)} ${Math.round(s * 100)}/100`; }
    else if (t.isNow && geoMsg) me.textContent = geoMsg;
    else if (t.isNow && (t.hour >= 22 || t.hour < 6)) me.textContent = "Late night: roads are quiet, so the map is mostly clear. Tap Evening to see the rush.";
    else me.textContent = "Green = light, red = heavy. Tap any spot for its score.";
  }

  function showOnboarding() {
    if (document.querySelector(".onboard")) return;
    const o = document.createElement("div");
    o.className = "onboard";
    o.innerHTML = `<div class="ob-card">
      <h2>Darbhanga Traffic Heatmap</h2>
      <p>The colours show <b>how busy each road and area usually is</b>: <span class="ob-g">green</span> is light, <span class="ob-r">red</span> is heavy.</p>
      <ul>
        <li><b>Live</b> follows the current time and shows the blue dot where you are.</li>
        <li><b>Morning, Afternoon, Evening, Night</b> or <b>Custom</b> preview other times of day.</li>
        <li><b>Tap any spot</b> for its traffic score and a Google Maps traffic cross-check.</li>
        <li>Add free <b>Google</b> and <b>HERE</b> keys under Data &amp; settings for live traffic readings.</li>
        <li>Pull up the bottom panel and use <b>Log jam here</b> when you see a jam. Your logs make it smarter.</li>
      </ul>
      <p class="small muted">It is an estimate from free public data (OpenStreetMap places, rail crossings, schools, main roads) and the time of day, not live phone tracking. Late at night most of the map is clear.</p>
      <button type="button" class="ob-go">Start and show my location</button>
    </div>`;
    document.body.appendChild(o);
    o.querySelector(".ob-go").onclick = () => { localStorage.setItem("dbg.onboarded.v1", "1"); o.remove(); followed = false; setLive(); };
  }

  // New version published? Reload once so the home-screen app stays current.
  async function checkUpdate() {
    try {
      const r = await fetch("version.json?t=" + Date.now(), { cache: "no-store" });
      const v = (await r.json()).v;
      if (v && v !== APP_VERSION && sessionStorage.getItem("dbg.reloadedFor") !== v) { sessionStorage.setItem("dbg.reloadedFor", v); location.reload(); }
    } catch { /* offline: keep current version */ }
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { checkUpdate(); render(); refreshLive(); } });

  // ---------- start ----------
  render();
  fetchOsm();
  setupBase().then(() => refreshLive(true));
  checkUpdate();
  if (localStorage.getItem("dbg.onboarded.v1")) setLive(); else showOnboarding();
  setInterval(() => { if (ui.now.checked) render(); }, 60 * 1000);
  setInterval(() => { if (ui.now.checked) refreshLive(); }, 60 * 1000); // each source keeps its own 10/15 min pace
})();
