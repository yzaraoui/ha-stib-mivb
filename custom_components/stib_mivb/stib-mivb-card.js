/**
 * STIB/MIVB Lovelace card
 * Adapted from Emilv2/stib-mivb-card to work with danito/hacs-stib-mivb.
 *
 * danito's integration creates ONE sensor per line per stop:
 *   state                  -> minutes until next vehicle
 *   attributes.next_passage-> ISO timestamp of the 2nd upcoming vehicle
 *   attributes.destination, line_id, stop_name_fr, stop_name_nl, ...
 * It exposes no colors / line type / messages, so those are set in the card config.
 *
 * Example:
 *   type: custom:stib-mivb-card
 *   title: Forest National
 *   show_stop: false      # stop name under the destination
 *   show_due_at: true     # extra "Due at" column (clock times)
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

  static getStubConfig() {
    return { title: "STIB/MIVB", entities: [] };
  }

  setConfig(config) {
    let entities = [];
    if (Array.isArray(config.entities)) entities = config.entities;
    else if (config.entity) entities = [config.entity];
    entities = entities
      .map((e) => (typeof e === "string" ? { entity: e } : e))
      .filter((e) => e && e.entity);
    if (!entities.length) {
      throw new Error('Please define "entities" (list of STIB sensors)');
    }
    this._config = Object.assign({}, config, { entities });

    const root = this.shadowRoot;
    while (root.firstChild) root.removeChild(root.firstChild);

    const card = document.createElement("ha-card");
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
    };
  }

  _update() {
    if (!this._config || !this._hass) return;
    const cfg = this._config;
    const rows = cfg.entities.map((e) => this._buildRow(e, this._hass));
    if (cfg.sort !== false) {
      rows.sort((a, b) => (a.first == null) - (b.first == null) || a.first - b.first);
    }

    const icons = { bus: "mdi:bus", tram: "mdi:tram", subway: "mdi:subway", metro: "mdi:subway" };
    const showIcon = cfg.show_icon !== false;

    let html = "";
    if (!rows.length) {
      html = '<div class="empty">No passages</div>';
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
          if (r.second != null) wait += ` <span class="next">${this._fmt(r.second)}</span>`;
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
            if (r.secondAt) at += ` <span class="next">${this._clock(r.secondAt)}</span>`;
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
    return (this._config ? this._config.entities.length : 1) + 1;
  }
}

customElements.define("stib-mivb-card", STIBMIVBCard);

window.customCards = window.customCards || [];
window.customCards.push({
  type: "stib-mivb-card",
  name: "STIB/MIVB card",
  description: "Waiting times for danito/hacs-stib-mivb sensors",
});
