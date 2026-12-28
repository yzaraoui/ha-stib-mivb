/**
 * ===========================================================================
 * CHANGES compared to the original stib-mivb-card.js (yzaraoui/ha-stib-mivb)
 * Every changed place in the code is tagged "CHANGE n" (search for "CHANGE").
 *
 *  CHANGE 1  Language: option `language: auto | fr | nl | en` (default auto = the
 *            Home Assistant language, English if it is not fr/nl/en). All texts
 *            come from the I18N table instead of being hard-coded in English.
 *  CHANGE 2  A vehicle at the stop (0 min) is written as a word ("Now") instead
 *            of the double arrow symbol.
 *  CHANGE 3  "Can I catch it?" Walking time to the stop, from (in this order):
 *              walk_minutes   fixed number (card level or per entity)
 *              walk_entity    a sensor whose state is the time in minutes
 *              walk_from      zone/person/device_tracker with latitude+longitude
 *                             (default zone.home): straight-line distance times
 *                             walk_detour (1.3) divided by walk_speed (4.8 km/h)
 *            walk_buffer (default 1) = minutes of margin. New "Walk" column with a
 *            verdict per line: "leave in 3'" / "leave now"; "Next one: leave in
 *            4'" (the first vehicle is struck through, the second highlighted);
 *            "Too late" (neither can be caught). The API only gives two vehicles.
 *  CHANGE 4  Colour thresholds: `thresholds: [{max: 2, color: red}, ...]`. The
 *            smallest max that fits wins; later than every max = normal colour.
 *            With a walking time the value tested is the time left before you
 *            must leave, otherwise the minutes of the vehicle. The colour is shown
 *            on the transport icon (status_on: icon, the default) or on a dot
 *            before the minutes when status_on: dot is set.
 *            Only safe colours are accepted (hex, names, rgb(), var(--x)).
 *  CHANGE 5  Visual editor: fields for language, walking time, walk_from, buffer,
 *            colour thresholds, size, max_rows and hide_unreachable.
 *  CHANGE 10 Visual editor: list of sensors (`entities`) with the walking time (or
 *            walk_from) of each line, and editor labels in French when Home Assistant
 *            is set to French.
 *  CHANGE 6  Exact timing: when the sensor has `current_passage` the verdict uses
 *            the real time left (to the second, 3 s tolerance) instead of the
 *            rounded minutes; otherwise it falls back to the minutes. The card also
 *            refreshes itself every 30 s, so "leave in 2'" does not go stale.
 *  CHANGE 7  New options: `max_rows` (limit the number of lines), `hide_unreachable`
 *            (hide lines you cannot catch any more), `size: compact | normal | large`.
 *  CHANGE 8  Safe to load twice (custom elements are only registered once), walking
 *            icon in the Walk column.
 *  CHANGE 9  Cleaner layout: the status colour can sit on the transport icon instead
 *            of a dot (`status_on: icon`, the default), the walk info can move under
 *            the destination (`layout: stacked`, good for phones) and the column
 *            headers can be hidden (`show_header: false`).
 *  CHANGE 13 Colours with a walking time (time left before you must leave): red =
 *            just in time (0-1 min), orange = small margin (2-3 min), green = more
 *            than 3 min, grey and dimmed line = too late. Your own `thresholds` still
 *            win over these defaults.
 *  CHANGE 11 Clearer right-hand side: "7 min" instead of an apostrophe, the following
 *            vehicle on its own line after "then" (`next_layout: below`, default, or
 *            `inline` for the old side-by-side look). Service messages get a
 *            separator, a small title and a tinted box so they read as a remark.
 *  CHANGE 12 With a walking time, the lines you can still catch come first (ordered by
 *            the moment you must leave) and the ones you cannot catch go to the bottom
 *            (`late_last: false` restores the plain time order). On a narrow card
 *            (under 480 px, `stack_below` to change, 0 to switch off) the layout
 *            switches to stacked by itself and the "Due at" column is dropped
 *            (`layout: auto`, the new default; `columns` or `stacked` force one).
 *
 *  (review) The card element is now display:block, so the width observer of CHANGE 12
 *            gets a real width; the visual editor shows layout "auto" like the card default;
 *            with show_next: false the second vehicle is still shown when the verdict is
 *            "Next one" (otherwise the verdict would point at a time you cannot see).
 *
 *  (5.2.3)  Per-entity walk_from / walk_entity are honoured (the editor offered them,
 *            the code ignored them), the whole file is wrapped in an IIFE so loading it
 *            twice (old manual copy + bundled URL) no longer throws a SyntaxError, an
 *            empty sensor search is cached for 5 s, and the visual editor refreshes its
 *            stop list when sensors change.
 *
 *  (5.2.2)  This is the version number of the complete package (card 5.2.1 +
 *            integration fixes + documentation).
 *
 *  (5.2.1)  Transport icon: only bus, tram, subway and metro are accepted as a type, anything
 *            else (for example "constructor") falls back to the bus icon, and the icon name
 *            is escaped. Before, an unexpected type could write odd text in the icon attribute.
 *
 *  (5.1)    The accent-stripping range is written /[\u0300-\u036f]/ (readable, plain ASCII) instead of
 *            two invisible combining characters. Same behaviour.
 *
 * Nothing else was changed: same sensors, same attributes, same filters.
 * ===========================================================================
 */

/**
 * STIB/MIVB Lovelace card
 * Adapted from Emilv2/stib-mivb-card to work with danito/hacs-stib-mivb.
 *
 * danito's integration creates ONE sensor per line per stop:
 *   state                  -> minutes until next vehicle
 *   attributes.next_passage-> ISO timestamp of the 2nd upcoming vehicle
 *   attributes.destination, line_id, stop_name_fr, stop_name_nl, ...
 * Newer versions of the integration also expose line_color, line_text_color,
 * line_type and messages; the card uses them, and the card config can override them.
 *
 * Show every line of a stop (the sensors are discovered automatically):
 *   type: custom:stib-mivb-card
 *   stop: MADOU                 # stop name in French or Dutch (case and accents ignored), or a list
 *   # stop_entity: sensor.madou_line_2_madou_simonis   # alternative: any one sensor of the stop
 *   lines: [2, 6]               # optional: only these lines
 *   exclude_lines: [66]         # optional: hide these lines
 *   destinations: [simonis]     # optional: only destinations containing one of these words
 *   hide_inactive: true         # hide lines without a vehicle right now (default true in stop mode)
 *   # With no "title" the card shows the stop name as its title.
 *
 * Explicit list of sensors (can be combined with the options above, always shown):
 *   type: custom:stib-mivb-card
 *   title: Forest National
 *   show_stop: false      # stop name under the destination
 *   show_due_at: true     # extra "Due at" column (clock times)
 *   show_next: true       # show the following vehicle too (default true; false = first only)
 *   time_format: 24       # "Due at" as 24h (23:59) or 12 (11:59 PM); default: HA profile setting
 *   show_messages: true   # service messages below the table (needs integration with messages)
 *   show_type: true       # "Type" header above the icon column
 *   show_icon: false      # hide the icon column
 *   sort: false           # keep your own order instead of sorting by time
 *   language: fr          # CHANGE 1: auto (default) | fr | nl | en
 *   walk_minutes: 4       # CHANGE 3: fixed walking time to the stop, in minutes
 *   walk_entity: sensor.x # CHANGE 3: or a sensor giving the walking time in minutes
 *   walk_from: person.me  # CHANGE 3: or distance from this entity (default zone.home)
 *   walk_buffer: 1        # CHANGE 3: minutes of margin (default 1)
 *   walk_detour: 1.3      # CHANGE 3: detour factor on the straight line (default 1.3)
 *   walk_speed: 4.8       # CHANGE 3: walking speed in km/h (default 4.8)
 *   show_walk: true       # CHANGE 3: show the Walk column (default true)
 *   walk: false           # CHANGE 3: same as show_walk: false; walk: true = distance from zone.home
 *   max_rows: 5           # CHANGE 7: show at most this many lines
 *   hide_unreachable: true  # CHANGE 7: hide lines you can no longer catch
 *   size: normal          # CHANGE 7: compact | normal | large
 *   status_on: icon       # CHANGE 9: icon (default) | dot, where the red/orange/green goes
 *   layout: auto          # CHANGE 9/12: auto (default) | columns | stacked (walk under the destination)
 *   stack_below: 480      # CHANGE 12: width in px under which auto becomes stacked (0 = never)
 *   late_last: true       # CHANGE 12: lines you cannot catch at the bottom (default true)
 *   show_header: false    # CHANGE 9: hide the column headers (default true)
 *   next_layout: below    # CHANGE 11: below (default) | inline, where the following vehicle goes
 *   thresholds:           # CHANGE 4: colours, smallest max that fits wins
 *     - { max: 2, color: "#d32f2f" }
 *     - { max: 5, color: orange }
 *     - { max: 15, color: "var(--success-color)" }
 *   entities:
 *     - entity: sensor.line_54_forest_national_forest_bervoets
 *       type: tram            # bus | tram | subway (optional, default bus)
 *       color: "E2001A"       # optional background color (hex)
 *       text_color: "FFFFFF"  # optional
 *       walk_minutes: 6       # CHANGE 3: optional, overrides the card-level value
 *     - sensor.line_97_forest_national_stalle
 */

// Wrapped in an IIFE so that loading the file twice (a leftover /local/stib-mivb-card.js
// plus the bundled URL, for example) does not redeclare the top-level constants and
// classes, which would throw a SyntaxError before the guards at the bottom run.
(() => {
// CHANGE 1: texts of the card, one table per language ({n} = number of minutes).
const STIB_I18N = {
  en: {
    line: "Line", towards: "Towards", dueIn: "Due in", dueAt: "Due at", type: "Type",
    now: "Now", noSensor: "No STIB sensor matches this stop and these filters",
    noPassages: "No passages", walk: "Walk", leaveIn: "leave in {n}'",
    leaveNow: "leave now", nextLeaveIn: "Next one: leave in {n}'",
    nextLeaveNow: "Next one: leave now", tooLate: "Too late",
    then: "then", info: "Service info",
  },
  fr: {
    line: "Ligne", towards: "Direction", dueIn: "Dans", dueAt: "Heure", type: "Type",
    now: "Maintenant", noSensor: "Aucun capteur STIB ne correspond \u00e0 cet arr\u00eat et \u00e0 ces filtres",
    noPassages: "Aucun passage", walk: "\u00c0 pied", leaveIn: "partez dans {n}'",
    leaveNow: "partez maintenant", nextLeaveIn: "Suivant : partez dans {n}'",
    nextLeaveNow: "Suivant : partez maintenant", tooLate: "Trop tard",
    then: "puis", info: "Info trafic",
  },
  nl: {
    line: "Lijn", towards: "Richting", dueIn: "Over", dueAt: "Tijd", type: "Type",
    now: "Nu", noSensor: "Geen STIB-sensor past bij deze halte en deze filters",
    noPassages: "Geen passages", walk: "Te voet", leaveIn: "vertrek over {n}'",
    leaveNow: "vertrek nu", nextLeaveIn: "Volgende: vertrek over {n}'",
    nextLeaveNow: "Volgende: vertrek nu", tooLate: "Te laat",
    then: "daarna", info: "Verkeersinfo",
  },
};

// CHANGE 10: default colours when a walking time is known. The value tested is the
// whole minutes left before you must leave: 0-1 = just in time (red), 2-3 = small
// margin (orange), more = comfortable (green). "Too late" is grey and dimmed.
const STIB_DEFAULT_THRESHOLDS = [
  { max: 1, color: "var(--error-color, #db4437)" },
  { max: 3, color: "var(--warning-color, #ffa600)" },
  { max: 9999, color: "var(--success-color, #43a047)" },
];
const STIB_LATE_COLOR = "var(--disabled-text-color, #9e9e9e)";

class STIBMIVBCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  static getConfigElement() {
    return document.createElement("stib-mivb-card-editor");
  }

  static getStubConfig() {
    return { title: "STIB/MIVB", stop: "MADOU" };
  }

  // CHANGE 6: redraw every 30 s even when no sensor changes, so that the time left
  // before leaving stays right (the card used to redraw only on sensor updates).
  connectedCallback() {
    if (!this._timer) this._timer = setInterval(() => this._update(), 30000);
    // CHANGE 12: follow the width of the card to switch to the stacked layout
    if (!this._ro && typeof ResizeObserver !== "undefined") {
      this._ro = new ResizeObserver((entries) => {
        const w = entries && entries[0] ? entries[0].contentRect.width : 0;
        this._setWidth(w);
      });
      this._ro.observe(this);
    }
  }

  _setWidth(w) {
    const cfg = this._config || {};
    const limit = cfg.stack_below != null && isFinite(Number(cfg.stack_below)) ? Number(cfg.stack_below) : 480;
    const narrow = w > 0 && limit > 0 && w < limit;
    if (narrow !== !!this._narrow) {
      this._narrow = narrow;
      if (this._hass && this._config) this._update();
    }
  }

  disconnectedCallback() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
    if (this._ro) {
      this._ro.disconnect();
      this._ro = null;
    }
  }

  setConfig(config) {
    const toList = (v) => (v == null || v === "" ? [] : Array.isArray(v) ? v : [v]);
    let entities = [];
    if (Array.isArray(config.entities)) entities = config.entities;
    else if (config.entity) entities = [config.entity];
    entities = entities
      .map((e) => (typeof e === "string" ? { entity: e } : e))
      .filter((e) => e && e.entity);
    const stops = toList(config.stop);
    const stopEntities = toList(config.stop_entity);
    if (!entities.length && !stops.length && !stopEntities.length) {
      throw new Error('Please define "stop", "stop_entity" or "entities"');
    }
    this._config = Object.assign({}, config, {
      entities,
      _stops: stops,
      _stopEntities: stopEntities,
    });
    this._discovered = [];
    this._discoveredAt = 0;

    const root = this.shadowRoot;
    while (root.firstChild) root.removeChild(root.firstChild);

    const card = document.createElement("ha-card");
    this._card = card;
    if (config.title) card.header = config.title;
    const content = document.createElement("div");
    content.id = "container";
    // CHANGE 7: text size
    content.style.fontSize = { compact: "0.85em", large: "1.35em" }[config.size] || "";
    const style = document.createElement("style");
    style.textContent = `
      :host { display: block; }
      table { width: 100%; padding: 0 16px 16px 16px; border-spacing: 0 6px; }
      th { text-align: left; font-weight: 500; color: var(--secondary-text-color); }
      td { vertical-align: middle; padding: 2px 4px; }
      .line-badge {
        display: inline-block; min-width: 2.75em; text-align: center;
        font-weight: bold; border-radius: 4px; border: 3px solid;
        font-size: 0.75rem; line-height: 1.6em;
      }
      .dest { color: var(--primary-text-color); }
      .stop { display: block; font-size: 0.75em; color: var(--secondary-text-color); }
      .wait { white-space: nowrap; text-align: right; font-weight: 500; }
      .wait .next { color: var(--secondary-text-color); font-weight: normal; }
      .empty { padding: 16px; color: var(--secondary-text-color); font-style: italic; }
      /* CHANGE 11: service messages look like a remark: separator, title, tinted box */
      .messages { margin: 4px 16px 16px 16px; padding-top: 10px;
                  border-top: 1px solid var(--divider-color, #e0e0e0); }
      .msgtitle { display: flex; align-items: center; gap: 4px; font-size: 0.7em;
                  text-transform: uppercase; letter-spacing: 0.06em;
                  color: var(--secondary-text-color); }
      .msgtitle ha-icon { --mdc-icon-size: 14px; }
      .msg { display: flex; gap: 12px; align-items: flex-start; margin-top: 8px;
             padding: 8px 10px; border-radius: 4px;
             border-left: 3px solid var(--warning-color, #ffa600);
             background: var(--secondary-background-color, #f5f5f5);
             font-size: 0.85em; color: var(--secondary-text-color); }
      .wait .then { display: block; font-size: 0.8em; font-weight: normal;
                    color: var(--secondary-text-color); }
      .wait .then .hl { color: var(--primary-text-color); font-weight: 600; }
      .msg .line-badge { flex: none; }
      /* CHANGE 3 + 4: status dot, struck-through missed vehicle, Walk column */
      .dot { display: inline-block; width: 0.6em; height: 0.6em; border-radius: 50%;
             margin-right: 6px; vertical-align: baseline; }
      .missed { text-decoration: line-through; opacity: 0.6; }
      .wait .next .hl { color: var(--primary-text-color); font-weight: 500; }
      .walkcell, th.walkh { padding-left: 14px; }
      .walkcell { font-size: 0.8em; line-height: 1.25; }
      .nohead thead { display: none; }
      .late { opacity: 0.55; }
      .sub { display: block; font-size: 0.75em; color: var(--secondary-text-color); }
      .sub ha-icon { --mdc-icon-size: 12px; margin-right: 2px; vertical-align: -2px; }
      .verdict-inline { font-weight: 500; }
      .walkcell ha-icon { --mdc-icon-size: 14px; margin-right: 2px; vertical-align: -3px; }
      .walkcell .verdict { display: block; font-weight: 500; }
    `;
    card.appendChild(content);
    card.appendChild(style);
    root.appendChild(card);
  }

  set hass(hass) {
    this._hass = hass;
    this._update();
  }

  // --- helpers -------------------------------------------------------------

  _esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[c]));
  }

  _hex(value, fallback) {
    const v = String(value == null ? "" : value).replace(/^#/, "");
    return /^[0-9a-fA-F]{3,8}$/.test(v) ? `#${v}` : fallback;
  }

  // lower case, no accents, single spaces: "Forêt  National" -> "foret national"
  _norm(value) {
    return String(value == null ? "" : value)
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/\s+/g, " ").trim();
  }

  // Find every STIB sensor of the configured stop(s), then apply the line filters.
  // Sensors are recognised by their attributes (line_id + stop_name_fr/nl), so no
  // entity naming convention is needed. The result is cached for 30 s (an empty
  // result is never cached, so a late-loading page recovers immediately).
  _discover(hass) {
    const cfg = this._config;
    if (!cfg._stops.length && !cfg._stopEntities.length) return [];
    // Cache hits for 30 s; an empty result only for 5 s, so the card recovers
    // quickly when the sensors appear, without rescanning every state change.
    const ttl = this._discovered.length ? 30000 : 5000;
    if (this._discoveredAt && Date.now() - this._discoveredAt < ttl) {
      return this._discovered;
    }

    const names = new Set(cfg._stops.map((s) => this._norm(s)));
    for (const id of cfg._stopEntities) {
      const a = (hass.states[id] && hass.states[id].attributes) || {};
      if (a.stop_name_fr) names.add(this._norm(a.stop_name_fr));
      if (a.stop_name_nl) names.add(this._norm(a.stop_name_nl));
    }
    names.delete("");

    const toSet = (v) =>
      new Set((v == null ? [] : Array.isArray(v) ? v : [v]).map((x) => this._norm(x)));
    const only = toSet(cfg.lines);
    const skip = toSet(cfg.exclude_lines);
    const words = [...toSet(cfg.destinations)];

    const found = [];
    for (const id of Object.keys(hass.states)) {
      if (!id.startsWith("sensor.")) continue;
      const a = hass.states[id].attributes || {};
      if (a.line_id == null || (!a.stop_name_fr && !a.stop_name_nl)) continue;
      if (!names.has(this._norm(a.stop_name_fr)) && !names.has(this._norm(a.stop_name_nl))) continue;
      const line = this._norm(a.line_id);
      if (only.size && !only.has(line)) continue;
      if (skip.has(line)) continue;
      if (words.length) {
        const dest = this._norm(a.destination);
        if (!words.some((w) => dest.includes(w))) continue;
      }
      found.push(id);
    }
    found.sort();
    this._discovered = found;
    this._discoveredAt = Date.now();
    return found;
  }

  _minutesFromNow(iso) {
    if (!iso) return null;
    const t = new Date(iso).getTime();
    if (isNaN(t)) return null;
    return Math.max(0, Math.round((t - Date.now()) / 60000));
  }

  // CHANGE 1: language of the card. `language: fr|nl|en` wins, otherwise the Home
  // Assistant language is used (English when it is not one of the three).
  _lang() {
    const wanted = String((this._config && this._config.language) || "auto").toLowerCase();
    if (STIB_I18N[wanted]) return wanted;
    const ha = String((this._hass && this._hass.language) || "en").toLowerCase().slice(0, 2);
    return STIB_I18N[ha] ? ha : "en";
  }

  _t(key, n) {
    return String(STIB_I18N[this._lang()][key]).replace("{n}", n == null ? "" : n);
  }

  // CHANGE 2: a vehicle at the stop (0 min) is written as a word instead of the
  // double arrow symbol that was used before.
  _fmt(min) {
    // CHANGE 11: "7 min" instead of the apostrophe (7 ')
    return min <= 0 ? this._esc(this._t("now")) : `${min}&nbsp;min`;
  }

  // CHANGE 11: the following vehicle, after the word "then" ("puis 14 min", "puis maintenant")
  _fmtThen(min) {
    const t = min <= 0 ? this._esc(this._t("now")).toLowerCase() : `${min}&nbsp;min`;
    return `${this._esc(this._t("then"))} ${t}`;
  }

  // CHANGE 4: only accept safe CSS colours (hex, names, rgb(), var(--x)).
  _color(value) {
    const c = String(value == null ? "" : value).trim();
    if (/^#[0-9a-fA-F]{3,8}$/.test(c)) return c;
    if (/^[a-zA-Z]{3,20}$/.test(c)) return c;
    if (/^rgba?\([0-9 ,.%\/]{5,40}\)$/.test(c)) return c;
    if (/^var\(--[a-zA-Z0-9-]{1,40}(, ?#?[0-9a-zA-Z]{3,8})?\)$/.test(c)) return c;
    return null;
  }

  // CHANGE 4: colour for a number of minutes. The smallest `max` that fits wins;
  // later than every max returns null (= normal colour).
  _thresholdColor(value) {
    const cfg = this._config || {};
    let list = Array.isArray(cfg.thresholds) ? cfg.thresholds : STIB_DEFAULT_THRESHOLDS;
    list = list
      .map((t) => ({ max: Number(t && t.max), color: this._color(t && t.color) }))
      .filter((t) => isFinite(t.max) && t.color)
      .sort((a, b) => a.max - b.max);
    for (const t of list) if (value <= t.max) return t.color;
    return null;
  }

  // CHANGE 3: walking time to the stop in minutes (or null when unknown).
  // Order, most specific first: entity walk_minutes > entity walk_entity >
  // entity walk_from (distance) > card walk_minutes > card walk_entity >
  // card walk_from (distance, or zone.home with `walk: true`).
  _walkMinutes(cfg, attrs, hass) {
    const card = this._config;
    if (card.walk === false) return null; // compatibility: `walk: false` switches the walk feature off
    const detour = card.walk_detour != null && Number(card.walk_detour) > 0 ? Number(card.walk_detour) : 1.3;
    const speed = card.walk_speed != null && Number(card.walk_speed) > 0 ? Number(card.walk_speed) : 4.8;
    const minutes = (v) => (v != null && v !== "" && isFinite(Number(v)) ? Math.max(0, Number(v)) : null);
    const stateMinutes = (id) => {
      const s = id ? hass.states[id] : null;
      return s && s.state !== "" && isFinite(Number(s.state)) ? Math.max(0, Number(s.state)) : null;
    };
    const distanceMinutes = (fromId) => {
      const from = hass.states[fromId || "zone.home"];
      const fa = (from && from.attributes) || {};
      const lat1 = Number(fa.latitude), lon1 = Number(fa.longitude);
      const lat2 = Number(attrs.latitude), lon2 = Number(attrs.longitude);
      if (![lat1, lon1, lat2, lon2].every((x) => isFinite(x)) || fa.latitude == null || attrs.latitude == null) return null;
      const rad = Math.PI / 180;
      const x = (lon2 - lon1) * rad * Math.cos(((lat1 + lat2) / 2) * rad);
      const y = (lat2 - lat1) * rad;
      const meters = 6371000 * Math.sqrt(x * x + y * y);
      return Math.max(1, Math.ceil((meters * detour) / ((speed * 1000) / 60)));
    };

    // Entity-level options override the card-level ones.
    let v = minutes(cfg.walk_minutes);
    if (v != null) return v;
    v = stateMinutes(cfg.walk_entity);
    if (v != null) return v;
    if (cfg.walk_from != null) {
      v = distanceMinutes(cfg.walk_from);
      if (v != null) return v;
    }

    v = minutes(card.walk_minutes);
    if (v != null) return v;
    v = stateMinutes(card.walk_entity);
    if (v != null) return v;

    // distance mode only when asked for (walk_from, or detour/speed, or walk: true),
    // so that cards without any walk option keep their original look
    const distanceAsked = card.walk_from != null || card.walk_detour != null ||
      card.walk_speed != null || card.walk === true;
    if (!distanceAsked) return null;
    return distanceMinutes(card.walk_from || "zone.home");
  }

  // CHANGE 3: can the person catch the first vehicle? Second one? (m1, m2 in minutes)
  //   leave: leave in `in` minutes; next: first is missed, second can be caught;
  //   late: neither. Returns null when there is no walking time or no vehicle.
  _verdict(m1, m2, walk) {
    if (m1 == null || walk == null) return null;
    const buf = this._config.walk_buffer != null && isFinite(Number(this._config.walk_buffer))
      ? Number(this._config.walk_buffer) : 1;
    // CHANGE 6: m1 and m2 can have decimals (exact timestamps); whole minutes are
    // shown, with 3 seconds of tolerance so the figure does not flicker
    const left = (d) => Math.max(0, Math.floor(d + 0.05));
    const d1 = m1 - walk - buf;
    if (d1 >= -0.05) return { kind: "leave", in: left(d1) };
    if (m2 != null) {
      const d2 = m2 - walk - buf;
      if (d2 >= -0.05) return { kind: "next", in: left(d2) };
    }
    return { kind: "late", in: null };
  }

  _verdictText(v) {
    if (!v) return "";
    if (v.kind === "late") return this._t("tooLate");
    if (v.kind === "leave") return v.in === 0 ? this._t("leaveNow") : this._t("leaveIn", v.in);
    return v.in === 0 ? this._t("nextLeaveNow") : this._t("nextLeaveIn", v.in);
  }

  // HH:MM. Card option `time_format: 24` or `12` wins, otherwise the Home Assistant
  // profile setting is used, otherwise the locale default.
  _clock(date) {
    const hass = this._hass || {};
    const fmt = String((this._config && this._config.time_format) ||
      (hass.locale && hass.locale.time_format) || "");
    const opts = { hour: "2-digit", minute: "2-digit" };
    if (fmt === "24") opts.hourCycle = "h23";
    else if (fmt === "12") opts.hour12 = true;
    const lang = hass.language || undefined;
    return date.toLocaleTimeString(lang, opts);
  }

  _buildRow(cfg, hass) {
    const st = hass.states[cfg.entity];
    const attrs = (st && st.attributes) || {};
    const valid = st && st.state !== "unavailable" && st.state !== "unknown" &&
      st.state !== "" && isFinite(Number(st.state));

    let line = cfg.line != null ? cfg.line : attrs.line_id;
    if (line == null) {
      const m = String(cfg.entity).match(/\.line_([^_]+)_/);
      line = m ? m[1] : "?";
    }
    // CHANGE 1: the stop name follows the card language (Dutch only for nl, French otherwise)
    const lang = this._lang() === "nl" ? "nl" : "fr";
    const stopName = attrs["stop_name_" + lang] || attrs.stop_name_fr || attrs.stop_name_nl || "";

    return {
      line,
      // card settings win; otherwise use what newer integration versions expose
      type: cfg.type || attrs.line_type || "bus",
      color: this._hex(cfg.color != null ? cfg.color : attrs.line_color, "#555555"),
      textColor: this._hex(
        cfg.text_color != null ? cfg.text_color : attrs.line_text_color, "#FFFFFF"),
      messages: Array.isArray(attrs.messages) ? attrs.messages : [],
      destination: cfg.destination || attrs.destination || (st && st.attributes.friendly_name) || cfg.entity,
      stopName,
      first: valid ? Number(st.state) : null,
      second: valid ? this._minutesFromNow(attrs.next_passage) : null,
      // clock times: the first one is derived from the minutes (about +/- 1 min),
      // the second one comes from the exact timestamp in "next_passage"
      // integration v2.x exposes the exact timestamp of the first vehicle as
      // "current_passage"; fall back to an estimate from the minutes otherwise
      firstAt: valid
        ? (attrs.current_passage && !isNaN(new Date(attrs.current_passage).getTime())
            ? new Date(attrs.current_passage)
            : new Date(Math.round((Date.now() + Number(st.state) * 60000) / 60000) * 60000))
        : null,
      secondAt:
        valid && attrs.next_passage && !isNaN(new Date(attrs.next_passage).getTime())
          ? new Date(attrs.next_passage)
          : null,
      firstExact: !!(valid && attrs.current_passage && !isNaN(new Date(attrs.current_passage).getTime())), // CHANGE 6
      missing: !st,
      discovered: !!cfg._discovered,
      walk: this._walkMinutes(cfg, attrs, hass), // CHANGE 3
    };
  }

  _update() {
    if (!this._config || !this._hass) return;
    const cfg = this._config;
    const stopMode = cfg._stops.length > 0 || cfg._stopEntities.length > 0;
    const explicit = cfg.entities;
    const have = new Set(explicit.map((e) => e.entity));
    const found = this._discover(this._hass)
      .filter((id) => !have.has(id))
      .map((id) => ({ entity: id, _discovered: true }));
    const all = explicit.concat(found).map((e) => this._buildRow(e, this._hass));

    // no title configured: use the stop name as the card title
    if (!cfg.title && stopMode && this._card) {
      const named = all.find((r) => r.discovered && r.stopName);
      this._card.header = named ? named.stopName : "";
    }

    // discovered lines without a vehicle right now are hidden unless hide_inactive: false
    let rows = cfg.hide_inactive === false
      ? all
      : all.filter((r) => !(r.discovered && r.first == null));
    if (cfg.sort !== false) {
      rows.sort((a, b) => (a.first == null) - (b.first == null) || a.first - b.first);
    }

    // CHANGE 6: verdict per row, from exact timestamps when available
    const nowMs = Date.now();
    for (const r of rows) {
      const m1 = r.first == null ? null
        : (r.firstExact ? (r.firstAt.getTime() - nowMs) / 60000 : r.first);
      const m2 = r.secondAt ? (r.secondAt.getTime() - nowMs) / 60000 : r.second;
      r.v = this._verdict(m1, m2, r.walk);
    }
    // CHANGE 12: catchable lines first, by the moment you must leave; the others last
    if (cfg.sort !== false && cfg.late_last !== false && rows.some((r) => r.v)) {
      const key = (r) => {
        if (r.v && r.v.kind === "late") return Infinity;
        if (r.v && r.v.kind === "next") return r.secondAt ? (r.secondAt.getTime() - nowMs) / 60000 : r.second;
        return r.first == null ? Infinity - 1 : (r.firstExact ? (r.firstAt.getTime() - nowMs) / 60000 : r.first);
      };
      rows = rows.map((r, i) => ({ r, i, k: key(r) }))
        .sort((a, b) => (a.k === b.k ? a.i - b.i : a.k < b.k ? -1 : 1))
        .map((x) => x.r);
    }
    // CHANGE 7: hide lines that cannot be caught, then limit the number of lines
    if (cfg.hide_unreachable) rows = rows.filter((r) => !(r.v && r.v.kind === "late"));
    const maxRows = Math.floor(Number(cfg.max_rows));
    if (isFinite(maxRows) && maxRows >= 1) rows = rows.slice(0, maxRows);
    this._rowCount = rows.length;

    const icons = { bus: "mdi:bus", tram: "mdi:tram", subway: "mdi:subway", metro: "mdi:subway" };
    const showIcon = cfg.show_icon !== false;

    let html = "";
    if (!rows.length) {
      html = '<div class="empty">' +
        // CHANGE 1: translated texts
        this._esc(stopMode && !all.length ? this._t("noSensor") : this._t("noPassages")) +
        "</div>";
    } else {
      // CHANGE 3: the Walk column only exists when at least one row has a walking time
      // CHANGE 9: layout "stacked" puts the walk info under the destination instead
      // CHANGE 12: layout auto = stacked when the card is narrow
      const auto = cfg.layout == null || cfg.layout === "auto";
      const stacked = cfg.layout === "stacked" || (auto && !!this._narrow);
      const dueAt = cfg.show_due_at && !(auto && this._narrow);
      const showWalk = !stacked && cfg.show_walk !== false && rows.some((r) => r.walk != null);
      // CHANGE 9: status colour on the transport icon (falls back to the dot without icon column)
      const onIcon = cfg.status_on !== "dot" && showIcon;
      // CHANGE 1: translated headers
      html += `<table${cfg.show_header === false ? ' class="nohead"' : ""}><thead><tr><th>${this._esc(this._t("line"))}</th>`;
      if (showIcon) html += `<th>${cfg.show_type ? this._esc(this._t("type")) : ""}</th>`;
      html += `<th>${this._esc(this._t("towards"))}</th><th style="text-align:right">${this._esc(this._t("dueIn"))}</th>`;
      if (dueAt) html += `<th style="text-align:right">${this._esc(this._t("dueAt"))}</th>`;
      if (showWalk) html += `<th class="walkh">${this._esc(this._t("walk"))}</th>`;
      html += "</tr></thead><tbody>";
      for (const r of rows) {
        // CHANGE 3 + 4: verdict (can I catch it?) and colour of the status dot
        const v = r.v;
        let dotColor = null;
        if (v) dotColor = v.kind === "late" ? STIB_LATE_COLOR : this._thresholdColor(v.in);
        else if (r.first != null && Array.isArray(cfg.thresholds)) dotColor = this._thresholdColor(r.first);
        const badge = `<span class="line-badge" style="border-color:${r.color};background-color:${r.color};color:${r.textColor}">${this._esc(r.line)}</span>`;
        let wait;
        if (r.missing) wait = "?";
        else if (r.first == null) wait = "–";
        else {
          // CHANGE 3 + 4: status dot, struck-through first vehicle when it is missed
          // and the second one highlighted
          const dot = dotColor && !onIcon ? `<span class="dot" style="background:${this._esc(dotColor)}"></span>` : "";
          const missed = v && v.kind === "next";
          const a = this._fmt(r.first);
          wait = dot + (missed ? `<span class="missed">${a}</span>` : a);
          if ((cfg.show_next !== false || missed) && r.second != null) {
            if (cfg.next_layout === "inline") {
              const b = this._fmt(r.second);
              wait += ` <span class="next">${missed ? `<span class="hl">${b}</span>` : b}</span>`;
            } else {
              // CHANGE 11: the following vehicle on its own line, after "then"
              const b = this._fmtThen(r.second);
              wait += `<span class="then">${missed ? `<span class="hl">${b}</span>` : b}</span>`;
            }
          }
        }
        html += v && v.kind === "late" ? '<tr class="late">' : "<tr>"; // CHANGE 10: dim what cannot be caught
        html += `<td>${badge}</td>`;
        if (showIcon) html += `<td><ha-icon icon="${this._esc(Object.prototype.hasOwnProperty.call(icons, r.type) ? icons[r.type] : icons.bus)}"${onIcon && dotColor ? ` style="color:${this._esc(dotColor)}"` : ""}></ha-icon></td>`;
        html += `<td class="dest">${this._esc(r.destination)}`;
        if (cfg.show_stop && r.stopName) html += `<span class="stop">${this._esc(r.stopName)}</span>`;
        // CHANGE 9: stacked layout, walking time and verdict under the destination
        if (stacked && cfg.show_walk !== false && r.walk != null) {
          const vc = v ? (v.kind === "late" ? STIB_LATE_COLOR : dotColor) : null;
          html += `<span class="sub"><ha-icon icon="mdi:walk"></ha-icon>${this._esc(r.walk)}&nbsp;min` +
            (v ? ` &middot; <span class="verdict-inline"${vc ? ` style="color:${this._esc(vc)}"` : ""}>${this._esc(this._verdictText(v))}</span>` : "") + "</span>";
        }
        html += "</td>";
        html += `<td class="wait">${wait}</td>`;
        if (dueAt) {
          let at = "–";
          if (r.firstAt) {
            at = this._clock(r.firstAt);
            if ((cfg.show_next !== false || (v && v.kind === "next")) && r.secondAt) at += ` <span class="next">${this._clock(r.secondAt)}</span>`;
          }
          html += `<td class="wait">${at}</td>`;
        }
        // CHANGE 3: Walk column (walking time and verdict)
        if (showWalk) {
          if (r.walk == null) html += "<td></td>";
          else {
            const vc = v ? (v.kind === "late" ? STIB_LATE_COLOR : dotColor) : null;
            const style = vc ? ` style="color:${this._esc(vc)}"` : "";
            html += `<td class="walkcell"><ha-icon icon="mdi:walk"></ha-icon>${this._esc(r.walk)}&nbsp;min` +
              (v ? `<span class="verdict"${style}>${this._esc(this._verdictText(v))}</span>` : "") + "</td>";
          }
        }
        html += "</tr>";
      }
      html += "</tbody></table>";
      if (cfg.show_messages) {
        const seen = new Set();
        let msgs = "";
        for (const r of rows) {
          for (const m of r.messages) {
            const key = r.line + "|" + m;
            if (seen.has(key)) continue;
            seen.add(key);
            msgs += `<div class="msg"><span class="line-badge" style="border-color:${r.color};background-color:${r.color};color:${r.textColor}">${this._esc(r.line)}</span><span>${this._esc(m)}</span></div>`;
          }
        }
        if (msgs) html += `<div class="messages"><div class="msgtitle"><ha-icon icon="mdi:information-outline"></ha-icon>${this._esc(this._t("info"))}</div>${msgs}</div>`;
      }
    }
    this.shadowRoot.getElementById("container").innerHTML = html;
  }

  getCardSize() {
    // rows actually shown (set by _update); falls back to the explicit entity count
    const n = this._rowCount != null
      ? this._rowCount
      : (this._config ? this._config.entities.length : 1);
    return Math.max(n, 1) + 1;
  }
}


// Visual editor: pick the stop from a list of the stops that really exist
// (read from the STIB sensors in Home Assistant) instead of typing its name.
class STIBMIVBCardEditor extends HTMLElement {
  setConfig(config) {
    this._config = config;
    this._render();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first || !this._config) {
      this._sig = this._stopSignature();
      if (this._config) this._render();
      return;
    }
    // Stops or lines can appear after the editor was opened (sensors loading late,
    // a stop added): rebuild the form only when that list actually changed.
    const sig = this._stopSignature();
    if (sig !== this._sig) {
      this._sig = sig;
      this._render();
    }
  }

  _stopSignature() {
    const parts = [];
    for (const [name, lines] of this._stops()) {
      parts.push(name + ":" + [...lines].sort().join(","));
    }
    parts.sort();
    return parts.join("|");
  }

  _stops() {
    const out = new Map(); // stop name -> Set(lines)
    const st = this._hass ? this._hass.states : {};
    for (const id of Object.keys(st)) {
      if (!id.startsWith("sensor.")) continue;
      const a = st[id].attributes || {};
      const name = a.stop_name_fr || a.stop_name_nl;
      if (!a.line_id || !name) continue;
      if (!out.has(name)) out.set(name, new Set());
      out.get(name).add(String(a.line_id));
    }
    return out;
  }

  _render() {
    if (!this._config || !this._hass) return;
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.computeLabel = (s) => s.label || s.name;
      this._form.addEventListener("value-changed", (ev) => {
        const cfg = Object.assign({}, ev.detail.value);
        for (const k of Object.keys(cfg)) {
          const v = cfg[k];
          if (v === "" || v == null || (Array.isArray(v) && !v.length)) delete cfg[k];
        }
        if (Array.isArray(cfg.entities)) {
          cfg.entities = cfg.entities
            .filter((e) => e && (typeof e === "string" || e.entity))
            .map((e) => {
              if (typeof e === "string") return e;
              const o = {};
              for (const k of Object.keys(e)) if (e[k] !== "" && e[k] != null) o[k] = e[k];
              return Object.keys(o).length === 1 ? o.entity : o;
            });
          if (!cfg.entities.length) delete cfg.entities;
        }
        this._config = cfg;
        this.dispatchEvent(new CustomEvent("config-changed", {
          detail: { config: cfg }, bubbles: true, composed: true,
        }));
      });
      this.appendChild(this._form);
    }
    const stops = this._stops();
    const names = [...stops.keys()].sort();
    let cur = this._config.stop;
    if (Array.isArray(cur)) cur = cur.length === 1 ? cur[0] : undefined; // lists: edit in YAML
    const norm = (x) => String(x).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    const match = names.find((n) => cur && norm(n) === norm(cur));
    const lines = new Set();
    if (match) stops.get(match).forEach((l) => lines.add(l));
    (this._config.lines || []).forEach((l) => lines.add(String(l)));
    const lineOpts = [...lines].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const bool = (name, label) => ({ name, label, selector: { boolean: {} } });
    const schema = [
      { name: "title", label: "Title (optional)", selector: { text: {} } },
      { name: "stop", label: "Stop", selector: { select: { options: names, custom_value: true, mode: "dropdown" } } },
      { name: "lines", label: "Only these lines (optional)",
        selector: { select: { options: lineOpts, multiple: true, custom_value: true, mode: "dropdown" } } },
      { name: "exclude_lines", label: "Hide these lines (optional)",
        selector: { select: { options: lineOpts, multiple: true, custom_value: true, mode: "dropdown" } } },
      // CHANGE 5: language and walking options in the visual editor
      // (thresholds can be edited in YAML)
      { name: "language", label: "Language",
        selector: { select: { options: [
          { value: "auto", label: "Auto (Home Assistant language)" },
          { value: "fr", label: "Fran\u00e7ais" }, { value: "nl", label: "Nederlands" },
          { value: "en", label: "English" }], mode: "dropdown" } } },
      { name: "walk_minutes", label: "Walking time to the stop, minutes (optional)",
        selector: { number: { min: 0, max: 60, mode: "box" } } },
      { name: "walk_from", label: "Or distance from this entity (person.xxx or zone.xxx)",
        selector: { entity: { filter: [{ domain: ["person", "zone", "device_tracker"] }] } } },
      { name: "walk_buffer", label: "Margin in minutes (default 1)",
        selector: { number: { min: 0, max: 30, mode: "box" } } },
      bool("show_walk", "Show the Walk column"),
      // CHANGE 5 + 7: thresholds (list of max + color), size, max_rows, hide_unreachable
      { name: "thresholds", label: "Color thresholds (list of max + color)", selector: { object: {} } },
      { name: "size", label: "Size",
        selector: { select: { options: [
          { value: "compact", label: "Compact" }, { value: "normal", label: "Normal" },
          { value: "large", label: "Large" }], mode: "dropdown" } } },
      { name: "max_rows", label: "Maximum number of lines (optional)",
        selector: { number: { min: 1, max: 30, mode: "box" } } },
      bool("hide_unreachable", "Hide lines I can no longer catch"),
      // CHANGE 9: layout, where the colour goes, column headers
      { name: "layout", label: "Layout",
        selector: { select: { options: [
          { value: "auto", label: "Automatic (stacked when the card is narrow)" },
          { value: "columns", label: "Columns (walk in its own column)" },
          { value: "stacked", label: "Stacked (walk under the destination)" }], mode: "dropdown" } } },
      { name: "status_on", label: "Red / orange / green on",
        selector: { select: { options: [
          { value: "icon", label: "The transport icon" }, { value: "dot", label: "A dot before the minutes" }], mode: "dropdown" } } },
      bool("show_header", "Show the column headers"),
      { name: "next_layout", label: "Following vehicle",
        selector: { select: { options: [
          { value: "below", label: "Below (then 14 min)" }, { value: "inline", label: "Next to the first one" }], mode: "dropdown" } } },
      bool("show_due_at", "Show \"Due at\" clock times"),
      bool("show_next", "Show the next vehicle too"),
      bool("show_type", "Show line type"),
      bool("show_stop", "Show stop name"),
      bool("show_messages", "Show service messages"),
      bool("hide_inactive", "Hide lines with no vehicle now"),
    ];
    // CHANGE 10: list of sensors with a walking time per line (the way most
    // dashboards are written: entities: [{entity, walk_minutes}]).
    schema.splice(2, 0, { name: "entities", label: "Sensors (lines), with walking time for each",
      selector: { object: { multiple: true, label_field: "entity", fields: {
        entity: { label: "Sensor", required: true, selector: { entity: { domain: "sensor" } } },
        walk_minutes: { label: "Walking time, minutes (optional)", selector: { number: { min: 0, max: 60, mode: "box" } } },
        walk_from: { label: "Or distance from (person.xxx or zone.xxx)", selector: { entity: { filter: [{ domain: ["person", "zone", "device_tracker"] }] } } },
      } } } });
    // CHANGE 10: editor labels follow the Home Assistant language (French here)
    const lang = String((this._hass.locale && this._hass.locale.language) || this._hass.language || "en").slice(0, 2);
    const FR = {
      "Title (optional)": "Titre (facultatif)", "Stop": "Arr\u00eat",
      "Sensors (lines), with walking time for each": "Capteurs (lignes), avec le temps de marche de chacun",
      "Sensor": "Capteur", "Walking time, minutes (optional)": "Temps de marche, minutes (facultatif)",
      "Or distance from (person.xxx or zone.xxx)": "Ou distance depuis (person.xxx ou zone.xxx)",
      "Only these lines (optional)": "Seulement ces lignes (facultatif)", "Hide these lines (optional)": "Masquer ces lignes (facultatif)",
      "Language": "Langue", "Auto (Home Assistant language)": "Auto (langue de Home Assistant)",
      "Walking time to the stop, minutes (optional)": "Temps de marche jusqu'\u00e0 l'arr\u00eat, en minutes (facultatif)",
      "Or distance from this entity (person.xxx or zone.xxx)": "Ou distance depuis cette entit\u00e9 (person.xxx ou zone.xxx)",
      "Margin in minutes (default 1)": "Marge en minutes (1 par d\u00e9faut)", "Show the Walk column": "Afficher la colonne Marche",
      "Color thresholds (list of max + color)": "Seuils de couleur (liste de max + couleur)", "Size": "Taille",
      "Compact": "Compact", "Normal": "Normal", "Large": "Grand",
      "Maximum number of lines (optional)": "Nombre maximum de lignes (facultatif)",
      "Hide lines I can no longer catch": "Masquer les lignes que je ne peux plus attraper", "Layout": "Disposition",
      "Automatic (stacked when the card is narrow)": "Automatique (empil\u00e9e si la carte est \u00e9troite)",
      "Columns (walk in its own column)": "Colonnes (marche dans sa colonne)", "Stacked (walk under the destination)": "Empil\u00e9e (marche sous la destination)",
      "Red / orange / green on": "Rouge / orange / vert sur", "The transport icon": "L'ic\u00f4ne du transport", "A dot before the minutes": "Un point avant les minutes",
      "Show the column headers": "Afficher les en-t\u00eates de colonnes", "Following vehicle": "V\u00e9hicule suivant",
      "Below (then 14 min)": "En dessous (puis 14 min)", "Next to the first one": "\u00c0 c\u00f4t\u00e9 du premier",
      "Show \"Due at\" clock times": "Afficher l'heure de passage", "Show the next vehicle too": "Afficher aussi le v\u00e9hicule suivant",
      "Show line type": "Afficher le type de ligne", "Show stop name": "Afficher le nom de l'arr\u00eat",
      "Show service messages": "Afficher les messages de service", "Hide lines with no vehicle now": "Masquer les lignes sans v\u00e9hicule en ce moment",
    };
    if (lang === "fr") {
      const tr = (o) => {
        if (Array.isArray(o)) o.forEach(tr);
        else if (o && typeof o === "object") {
          if (typeof o.label === "string" && FR[o.label]) o.label = FR[o.label];
          Object.values(o).forEach((v) => { if (v && typeof v === "object") tr(v); });
        }
      };
      tr(schema);
    }
    const data = Object.assign({ show_next: true, hide_inactive: true, show_walk: true, language: "auto", show_header: true, layout: "auto", status_on: "icon", next_layout: "below" }, this._config);
    if (cur !== undefined) data.stop = cur;
    if (Array.isArray(data.entities)) data.entities = data.entities.map((e) => (typeof e === "string" ? { entity: e } : e));
    this._form.hass = this._hass;
    this._form.schema = schema;
    this._form.data = data;
  }
}
// CHANGE 8: register only once (loading the file twice used to throw an error)
if (!customElements.get("stib-mivb-card-editor")) customElements.define("stib-mivb-card-editor", STIBMIVBCardEditor);

if (!customElements.get("stib-mivb-card")) customElements.define("stib-mivb-card", STIBMIVBCard);

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "stib-mivb-card")) window.customCards.push({
  type: "stib-mivb-card",
  name: "STIB/MIVB card",
  description: "Waiting times for danito/hacs-stib-mivb sensors",
});
})();

