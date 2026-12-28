# STIB/MIVB — Home Assistant Integration

<!-- ha-marketplace:exclude-start -->

[![License][license-shield]](LICENSE)
[![Project Maintenance][maintenance-shield]][user_profile]

<!-- ha-marketplace:exclude-end -->

Monitor real-time bus/tram/metro waiting times from the **Brussels public transport network (STIB/MIVB)** directly in Home Assistant.

> Based on [danito/hacs-stib-mivb](https://github.com/danito/hacs-stib-mivb). This version adds line colors and types, service messages, a direction attribute and a ready-made Lovelace card. The card is an adaptation of [Emilv2/stib-mivb-card](https://github.com/Emilv2/stib-mivb-card), rewritten for the sensors of this integration.

---

## What's included

This repository contains two parts that work together:

| Part | Location | What it does |
|---|---|---|
| **Integration** | `custom_components/stib_mivb/` | Creates one sensor per line at each stop, with waiting times, line colors and types, and service messages. Installed from the Marketplace (HACS). |
| **Lovelace card** (`stib-mivb-card`) | `custom_components/stib_mivb/www/stib-mivb-card.js` | A dashboard card that shows several lines in one table with colored line badges, minutes and clock times, and service messages. Shipped inside the integration and registered as a dashboard resource at setup, see [Lovelace card](#lovelace-card). |

The card is optional. The sensors also work with any standard Home Assistant card.

---

## Changes compared to danito/hacs-stib-mivb

This repository continues [danito/hacs-stib-mivb](https://github.com/danito/hacs-stib-mivb) (MIT, v2.2.6) and keeps its sensors, so existing setups keep working. It adds:

| Area | What was added |
|---|---|
| Line colors and types | `line_color`, `line_text_color` and `line_type` (bus, tram, metro) on every sensor, read from the GTFS data and cached for a week |
| Service messages | A `messages` attribute with the travellers-information messages for the line and the stop, refreshed every 5 minutes |
| Direction | A `direction` attribute (`City` or `Suburb`) |
| Adding stops later | Stops added after the first setup, with **Configure → Add another stop**, now get their sensors. In danito's v2.2.6 the options screen saved the new stops where the integration never reads them, so they were stored but no sensors were created |
| Lovelace card | A new card, `stib-mivb-card`, which danito's repository does not have: colored line badges and type icons, "Due at" clock times (12h or 24h), the next vehicle (`show_next`), service messages, `stop: NAME` mode that shows all lines of a stop, line filters (`lines`, `exclude_lines`, `destinations`, `hide_inactive`) and a visual editor with a stop dropdown |

Because it uses the same domain, `stib_mivb`, it is a drop-in replacement for danito's integration. It cannot be installed next to another integration that also uses the `stib_mivb` domain, because Home Assistant loads only one `custom_components/stib_mivb` folder.

---

## Features

- 🚌 **One device per stop name** — all platforms of the same stop are grouped together  
- ⏱️ **One sensor per line at each stop** — shows minutes until the next arrival  
- 🔍 **Search stops by name** — type "forest" to find all stops containing that word  
- 🌍 **French or Dutch** display language (chosen at setup)  
- 📍 **Rich attributes** — coordinates, stop names in both languages, destination, direction, platform IDs, exact arrival times  
- 🎨 **Line colors and types** — official STIB color, text color and type (tram / metro / bus) for every line  
- 📢 **Service messages** — works, diversions and disruptions that affect the line at your stop  
- 🗓️ **Lovelace card included** — line badges, due-in minutes, due-at clock times and messages  
- 🔄 **Configurable polling interval** (default 30 s)  
- ➕ **Add more stops at any time** via the integration options  
- 🛑 **Short-turn proof** — sensor names always use the canonical end-of-line destination, not a temporary short-turn destination  

---

## Prerequisites — API Key

This integration requires a free API key from the STIB/MIVB open data portal.

1. Go to **[api-management-opendata-production.developer.azure-api.net](https://api-management-opendata-production.developer.azure-api.net/)**  
2. Log in or create a free account  
3. Go to your **Profile** page  
4. Subscribe to the **"Standard"** product  
5. Copy your **primary or secondary key** — you will need it during setup  

---

## Install from the Marketplace

[![Open STIB/MIVB in your Home Assistant Marketplace][marketplace-badge]][marketplace-link]

Open the repository with the button above. If it is outside the default catalog, add it as a custom repository when prompted. Then select **Install** and restart Home Assistant.

To add it by hand: **Marketplace → ⋮ → Custom repositories**, paste `https://github.com/yzaraoui/ha-stib-mivb`, choose category **Integration**, then **Download**.

For a manual installation, copy `custom_components/stib_mivb` from the latest release into the `custom_components` folder of your Home Assistant configuration directory, and restart Home Assistant.

The Marketplace installs the integration, which includes the **`stib-mivb-card`** dashboard card: since **v2.4.5** there is no separate card install and no manual dashboard resource — the integration serves the card and registers it at setup, see [How the card is installed](#how-the-card-is-installed) and [Upgrading from v2.4.4 or earlier](#upgrading-from-v244-or-earlier).

> If you previously installed another STIB/MIVB integration that uses the same `stib_mivb` domain (for example the original `danito/hacs-stib-mivb`), remove it first. Two copies cannot be installed at the same time.

---

## Setup

1. Go to **Settings → Devices & Services → Add integration → STIB/MIVB**  
2. Choose your preferred **display language** (French or Dutch) and enter your **API key**  
3. Wait a few seconds while the integration downloads the full stop catalogue (~2 400 stops)  
4. **Search** for a stop by typing part of its name (e.g. `forest`)  
5. **Select** the stop name from the results — all physical platforms are grouped automatically  
6. Repeat steps 4–5 to add more stops, then click **Finish**  

---

## Sensors

Each sensor is named **`sensor.line_<LINE>_<STOP_NAME>_<DESTINATION>`** and belongs to a device named after the stop.

The sensor name includes both the **stop name** and the **canonical destination**, so sensors remain unique and readable even when the same line passes through multiple monitored stops.

For example, monitoring both **FOREST NATIONAL** and **SAINT-DENIS** on line 54 produces:

- `sensor.line_54_forest_national_forest_bervoets` — Line 54 at Forest National, towards Forest (Bervoets)
- `sensor.line_54_saint_denis_forest_bervoets` — Line 54 at Saint-Denis, towards Forest (Bervoets)

Both sensors appear under their respective devices (**FOREST NATIONAL** and **SAINT-DENIS**) in the device registry.

### Short-turn handling

When a line is temporarily short-turning (e.g. line 54 terminating at WIELS instead of FOREST (BERVOETS)), the sensor name and unique ID are always based on the **canonical end-of-line destination** fetched from the static timetable. This prevents phantom sensors being created during disruptions. The real-time destination is still visible as the `destination` attribute.

| State | Meaning |
|---|---|
| `number` | Minutes until the next vehicle arrives |
| `unavailable` | API unreachable or no service |

### Attributes

| Attribute | Description |
|---|---|
| `current_passage` | ISO timestamp of the **next** vehicle (exact arrival time) |
| `next_passage` | ISO timestamp of the **second** upcoming vehicle |
| `next_passage_minutes` | Minutes until the second vehicle |
| `latitude` / `longitude` | Stop GPS coordinates |
| `stop_name_fr` | Stop name in French |
| `stop_name_nl` | Stop name in Dutch |
| `destination` | Current real-time destination (in your chosen language) |
| `direction` | Direction of travel from the static timetable (`City` or `Suburb`); can be empty |
| `line_id` | Line number |
| `point_ids` | List of all physical platform IDs grouped under this stop |
| `line_color` | Official line color as hex without `#` (e.g. `ED6C23`) |
| `line_text_color` | Text color to use on that background, hex without `#` |
| `line_type` | `tram`, `subway` or `bus` |
| `messages` | List of service messages for this line at this stop, in your chosen language (empty list when there are none) |

### Line colors and types

Color, text color and type come from the `routes.txt` file of the STIB/MIVB GTFS feed (`route_color`, `route_text_color`, `route_type`: 0 = tram, 1 = metro, 3 = bus). They are matched to the sensor by line number.

The GTFS feed is large, so it is downloaded **in the background** the first time the integration starts. Only the small line table is kept, in Home Assistant's `.storage/stib_mivb_line_info`, and it is refreshed once a week. If the download fails, the integration keeps working and the three attributes are simply empty (a previously saved table is reused if there is one).

### Service messages

Messages come from the STIB/MIVB `TravellersInformation` dataset and are refreshed every 5 minutes. A message is shown on a sensor when:

- it names the sensor's **line**, and
- it names one of the stop's **platforms** (suffix letters such as `A` or `F` in point IDs are ignored when comparing).

A message that names only a line applies to that line at every stop. A message that names only a stop applies to every line at that stop. A message that names neither is treated as network-wide and is not shown. The message text follows the language you chose at setup (English text is used if a translation is missing).

---

## Lovelace card

### Built-in entities card

```yaml
type: entities
title: "🚌 Forest National"
entities:
  - entity: sensor.line_54_forest_national_forest_bervoets
    name: "Line 54 → Forest (Bervoets)"
    icon: mdi:tram
  - entity: sensor.line_97_forest_national_stalle
    name: "Line 97 → Stalle"
    icon: mdi:bus
```

### STIB/MIVB card (`stib-mivb-card.js`)

A custom card that lists several lines in one table, sorted by next arrival, with the official line colors, the metro/tram/bus icon, the minutes until the next two vehicles, their clock times and the service messages.

#### How the card is installed (v2.4.5 and later)

Nothing to copy and no resource to add by hand — the card comes with the integration:

1. Install or update **STIB/MIVB** (Marketplace/HACS → Install/Update, or copy `custom_components/stib_mivb` — which now contains `www/stib-mivb-card.js` — into your `custom_components` folder) and restart Home Assistant.
2. When the integration starts it serves the card at `/stib_mivb/stib-mivb-card.js` and adds that URL to **Settings → Dashboards → ⋮ → Resources** as a **JavaScript module** (once; it is not added a second time afterwards).
3. Reload the dashboard with Ctrl+Shift+R.

You can check the result in **Settings → Dashboards → ⋮ → Resources**: `/stib_mivb/stib-mivb-card.js` should be listed as a JavaScript module. If you remove it there, reloading the integration adds it back.

#### Upgrading from v2.4.4 or earlier

Earlier versions did not ship the card. You copied `www/stib-mivb-card.js` from the repository to `/config/www/stib-mivb-card.js` on your Home Assistant and added a `/local/stib-mivb-card.js` dashboard resource by hand. What changed:

| | v2.4.4 and earlier | v2.4.5 and later |
|---|---|---|
| Card file | copied by hand from the repo to `/config/www/stib-mivb-card.js` | bundled at `custom_components/stib_mivb/www/stib-mivb-card.js`, installed with the integration |
| URL the card is served from | `/local/stib-mivb-card.js` | `/stib_mivb/stib-mivb-card.js` |
| Dashboard resource | added by hand in **Settings → Dashboards → Resources** | added automatically when the integration starts |
| Card updated by a Marketplace/HACS update | no — had to be copied again by hand | yes, it arrives with the integration |

The migration is automatic:

1. Update the integration (Marketplace/HACS **Update**, or replace `custom_components/stib_mivb` with the new release) and restart Home Assistant.
2. On startup the integration finds your existing `/local/stib-mivb-card.js` resource (also with a `?v=…` suffix) and **changes its URL in place** to `/stib_mivb/stib-mivb-card.js`. No second resource is added, and nothing in your dashboard configuration changes — `type: custom:stib-mivb-card` and its options stay the same.
3. Reload the dashboard with Ctrl+Shift+R.
4. Optional: delete the old `/config/www/stib-mivb-card.js`. It is no longer served or referenced.

Notes:

- If you had never added the resource by hand, it is simply added on the next start.
- The card now guards its `customElements.define` calls, so an old manual copy that is still loaded somewhere cannot break the dashboard.
- If your Lovelace resources are defined in YAML (`resources:` under `lovelace:` in `configuration.yaml`), Home Assistant does not let the integration add or change a resource. Add the module yourself and remove the old `/local` entry:

  ```yaml
  lovelace:
    resources:
      - url: /stib_mivb/stib-mivb-card.js
        type: module
  ```


**Example: all lines of a stop**

Give the stop name and the card finds all the sensors of that stop by itself:

```yaml
type: custom:stib-mivb-card
stop: MADOU
show_due_at: true
time_format: 24
show_messages: true
```

You don't have to type the name: in the dashboard editor, add the card and use the visual editor. The **Stop** field is a dropdown of the stops that exist in your Home Assistant (read from the STIB sensors), and the line filters list the lines of the chosen stop. In YAML mode Home Assistant cannot suggest values.

The name can be the French or the Dutch stop name; case and accents are ignored. Without a `title` the card shows the stop name as its title. Instead of the name you can give any one sensor of the stop:

```yaml
type: custom:stib-mivb-card
stop_entity: sensor.line_2_madou_simonis
```

**Show only some lines**

```yaml
type: custom:stib-mivb-card
stop: MADOU
lines: [2, 6]            # only these lines
# exclude_lines: [66]    # or: hide these lines
# destinations: [simonis, roi]   # only destinations containing one of these words
```

By default, lines of the stop that have no vehicle right now are hidden. Set `hide_inactive: false` to show them with a `–`.

**Example: a fixed list of sensors**

```yaml
type: custom:stib-mivb-card
title: Madou
show_due_at: true
entities:
  - sensor.line_2_madou_simonis
  - sensor.line_6_madou_roi_baudouin
```

Use the real entity IDs from **Developer Tools → States** (filter on `sensor.line_`). Colors and icons are taken from the sensors' `line_color`, `line_text_color` and `line_type` attributes. You can combine `stop` with `entities`: the listed sensors are always shown, and the filters only apply to the lines found through `stop`.

**Card options**

| Option | Default | Description |
|---|---|---|
| `title` | — | Card title |
| `stop` | — | Stop name (French or Dutch), or a list of names. The card shows all the lines of that stop |
| `stop_entity` | — | Any one sensor of the stop, instead of the name |
| `lines` | all | With `stop`: show only these line numbers, e.g. `[2, 6]` |
| `exclude_lines` | none | With `stop`: hide these line numbers |
| `destinations` | all | With `stop`: show only destinations containing one of these words |
| `hide_inactive` | `true` | With `stop`: hide lines that have no vehicle right now |
| `entity` / `entities` | — | One sensor, or a list of sensors, always shown. Each item is an entity ID or an object (see below). You need `stop`, `stop_entity` or `entities` |
| `show_due_at` | `false` | Add a "Due at" column with clock times |
| `show_next` | `true` | Show the following vehicle after the first one (minutes and "Due at"). `false` = first vehicle only |
| `time_format` | Home Assistant profile | `24` (23:59) or `12` (11:59 PM) for the "Due at" column |
| `show_messages` | `false` | Show service messages under the table |
| `show_stop` | `false` | Show the stop name under the destination (useful when mixing stops) |
| `show_type` | `false` | Write "Type" above the icon column |
| `show_icon` | `true` | Show the metro/tram/bus icon column |
| `sort` | `true` | Sort rows by next arrival; `false` keeps your order |

**Options per entity** (all optional)

| Option | Description |
|---|---|
| `entity` | The sensor entity ID |
| `type` | Override the icon: `bus`, `tram` or `subway` |
| `color` | Override the badge color (hex, e.g. `F28A00`) |
| `text_color` | Override the badge text color |
| `line` | Override the line number shown in the badge |
| `destination` | Override the destination text |

**How the times are calculated**

- **Due in**: the first value is the sensor state (minutes to the next vehicle). The second is computed in the browser from `next_passage`. The card has no timer of its own and refreshes when the sensors update, so values can lag by up to one polling interval.  
- **Due at**: the first time is the sensor's `current_passage`; the second is `next_passage`. If `current_passage` is missing, the first time is estimated from the minutes and can be off by about a minute.  

---

## Data sources

- **Static data** (stops, names, GPS): STIB/MIVB Open Data — `StopDetails` endpoint  
- **Static timetable** (canonical destinations): STIB/MIVB Open Data — `stopsByLine` endpoint  
- **Real-time data** (waiting times): STIB/MIVB Open Data — `WaitingTimes` endpoint  
- **Service messages**: STIB/MIVB Open Data — `TravellersInformation` endpoint  
- **Line colors and types**: STIB/MIVB GTFS static feed (`/api/gtfs/feed/stibmivb/static`, file `routes.txt`)  

All endpoints require the `bmc-partner-key` header with your API key.

---

## Options

After setup, go to **Settings → Devices & Services → STIB/MIVB → Configure** to:

- Adjust the **polling interval**  
- **Add additional stops** using the same name-search flow: choose **Add another stop**, search, pick the stop, **Submit**, and then **Save & close** on the menu that comes back (the last click saves the new stops). The new device and its sensors appear after the integration reloads  

---

## Troubleshooting

- **`line_color` / `line_type` are empty** — the GTFS download runs in the background after the first start and can take a moment. Check the log (filter on `stib_mivb`) for "Line info loaded" or "Could not load line colors/types". Enable debug logging with:

  ```yaml
  logger:
    default: warning
    logs:
      custom_components.stib_mivb: debug
  ```

- **No messages on a card** — most stops have no active message. To list every sensor that currently has one, run this in **Developer Tools → Template**:

  ```
  {% for s in states.sensor if s.attributes.messages is defined and s.attributes.messages | length > 0 %}
  {{ s.entity_id }}: {{ s.attributes.messages }}
  {% endfor %}
  ```

- **The card shows `?`** — the entity ID in the card config does not exist; copy it from Developer Tools → States.  
- **The card shows `–`** — the sensor is `unavailable` or `unknown`.  
- **"Custom element doesn't exist: stib-mivb-card"** — the resource is not loaded. Open **Settings → Dashboards → ⋮ → Resources** and check that `/stib_mivb/stib-mivb-card.js` is listed as a JavaScript module; reloading the integration re-adds it. Then reload the dashboard with Ctrl+Shift+R. If you use YAML-defined resources, add the module in `configuration.yaml` as shown in [Lovelace card](#lovelace-card).  

---

## Contributing

Pull requests are welcome! Please open an issue first to discuss major changes.

## License

MIT

[license-shield]: https://img.shields.io/badge/license-MIT-green.svg?style=for-the-badge
[maintenance-shield]: https://img.shields.io/badge/maintainer-%40yzaraoui-blue.svg?style=for-the-badge
[user_profile]: https://github.com/yzaraoui
[marketplace-badge]: https://my.home-assistant.io/badges/marketplace_repository.svg
[marketplace-link]: https://my.home-assistant.io/redirect/marketplace_repository/?owner=yzaraoui&repository=ha-stib-mivb&category=integration
