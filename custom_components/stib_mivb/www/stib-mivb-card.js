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
 *   entities:
 *     - entity: sensor.line_54_forest_national_forest_bervoets
 *       type: tram            # bus | tram | subway (optional, default bus)
 *       color: "E2001A"       # optional background color (hex)
 *       text_color: "FFFFFF"  # optional
 *     - sensor.line_97_forest_national_stalle
 */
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
    const style = document.createElement("style");
    style.textContent = `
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
      .messages { padding: 0 16px 16px 16px; }
      .msg { display: flex; gap: 12px; align-items: flex-start; margin-top: 8px;
             font-size: 0.85em; color: var(--secondary-text-color); }
      .msg .line-badge { flex: none; }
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
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .toLowerCase().replace(/\s+/g, " ").trim();
  }

  // Find every STIB sensor of the configured stop(s), then apply the line filters.
  // Sensors are recognised by their attributes (line_id + stop_name_fr/nl), so no
  // entity naming convention is needed. The result is cached for 30 s (an empty
  // result is never cached, so a late-loading page recovers immediately).
  _discover(hass) {
    const cfg = this._config;
    if (!cfg._stops.length && !cfg._stopEntities.length) return [];
    if (this._discovered.length && Date.now() - this._discoveredAt < 30000) {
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

  _fmt(min) {
    return min <= 0 ? "⇊" : `${min}&nbsp;&#8217;`;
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
    const lang = (hass.language || "fr").toLowerCase().startsWith("nl") ? "nl" : "fr";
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
      missing: !st,
      discovered: !!cfg._discovered,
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
    const rows = cfg.hide_inactive === false
      ? all
      : all.filter((r) => !(r.discovered && r.first == null));
    this._rowCount = rows.length;
    if (cfg.sort !== false) {
      rows.sort((a, b) => (a.first == null) - (b.first == null) || a.first - b.first);
    }

    const icons = { bus: "mdi:bus", tram: "mdi:tram", subway: "mdi:subway", metro: "mdi:subway" };
    const showIcon = cfg.show_icon !== false;

    let html = "";
    if (!rows.length) {
      html = '<div class="empty">' +
        (stopMode && !all.length
          ? "No STIB sensor matches this stop and these filters"
          : "No passages") +
        "</div>";
    } else {
      html += "<table><thead><tr><th>Line</th>";
      if (showIcon) html += `<th>${cfg.show_type ? "Type" : ""}</th>`;
      html += "<th>Towards</th><th style=\"text-align:right\">Due in</th>";
      if (cfg.show_due_at) html += "<th style=\"text-align:right\">Due at</th>";
      html += "</tr></thead><tbody>";
      for (const r of rows) {
        const badge = `<span class="line-badge" style="border-color:${r.color};background-color:${r.color};color:${r.textColor}">${this._esc(r.line)}</span>`;
        let wait;
        if (r.missing) wait = "?";
        else if (r.first == null) wait = "–";
        else {
          wait = this._fmt(r.first);
          if (cfg.show_next !== false && r.second != null) wait += ` <span class="next">${this._fmt(r.second)}</span>`;
        }
        html += "<tr>";
        html += `<td>${badge}</td>`;
        if (showIcon) html += `<td><ha-icon icon="${icons[r.type] || icons.bus}"></ha-icon></td>`;
        html += `<td class="dest">${this._esc(r.destination)}`;
        if (cfg.show_stop && r.stopName) html += `<span class="stop">${this._esc(r.stopName)}</span>`;
        html += "</td>";
        html += `<td class="wait">${wait}</td>`;
        if (cfg.show_due_at) {
          let at = "–";
          if (r.firstAt) {
            at = this._clock(r.firstAt);
            if (cfg.show_next !== false && r.secondAt) at += ` <span class="next">${this._clock(r.secondAt)}</span>`;
          }
          html += `<td class="wait">${at}</td>`;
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
        if (msgs) html += `<div class="messages">${msgs}</div>`;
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
    if (first) this._render();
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
      bool("show_due_at", "Show \"Due at\" clock times"),
      bool("show_next", "Show the next vehicle too"),
      bool("show_type", "Show line type"),
      bool("show_stop", "Show stop name"),
      bool("show_messages", "Show service messages"),
      bool("hide_inactive", "Hide lines with no vehicle now"),
    ];
    const data = Object.assign({ show_next: true, hide_inactive: true }, this._config);
    if (cur !== undefined) data.stop = cur;
    this._form.hass = this._hass;
    this._form.schema = schema;
    this._form.data = data;
  }
}
// Guarded: the card may be loaded twice (bundled resource + a manual /local copy)
if (!customElements.get("stib-mivb-card-editor")) {
  customElements.define("stib-mivb-card-editor", STIBMIVBCardEditor);
}

if (!customElements.get("stib-mivb-card")) {
  customElements.define("stib-mivb-card", STIBMIVBCard);
}

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "stib-mivb-card")) {
  window.customCards.push({
    type: "stib-mivb-card",
    name: "STIB/MIVB card",
    description: "Waiting times for danito/hacs-stib-mivb sensors",
  });
}
