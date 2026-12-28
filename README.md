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
| **Lovelace card** (`stib-mivb-card`) | `custom_components/stib_mivb/www/stib-mivb-card.js` | A dashboard card that shows several lines in one table with colored line badges, minutes, clock times and service messages, and — with a walking time — whether you can still catch the vehicle. Shipped inside the integration and registered as a dashboard resource at setup, see [Lovelace card](#lovelace-card). |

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
| Lovelace card | A new card, `stib-mivb-card`, which danito's repository does not have: colored line badges and type icons, "Due at" clock times (12h or 24h), the next vehicle (`show_next`), service messages, `stop: NAME` mode that shows all lines of a stop, line filters (`lines`, `exclude_lines`, `destinations`, `hide_inactive`), a walking-time check ("leave in 3′", "Next one: leave in 4′" or "Too late", also settable per line) with a red, orange or green status on the transport icon and a grey "too late", optional color thresholds, a phone-friendly layout, a clearer "then 14 min" for the following vehicle, a tidy service-message box, French, Dutch and English texts, and a visual editor with a stop dropdown |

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
- 🗓️ **Lovelace card included** — bundled with the integration (installed and registered automatically), with line badges, due-in minutes, due-at clock times and messages  
- 🚶 **Can I catch it?** — optional walking time with a "leave in 3′" / "Next one" / "Too late" verdict, a red, orange or green status on the transport icon and a phone-friendly layout  
- 🌐 **Card texts in French, Dutch or English** — follow Home Assistant by default, independent of the integration language  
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

The Marketplace installs the integration, which includes the **`stib-mivb-card`** dashboard card: since v2.4.5 there is no separate card install and no manual dashboard resource — the integration serves the card and registers it at setup, see [How the card is installed](#how-the-card-is-installed) and [Upgrading from v2.4.4 or earlier](#upgrading-from-v244-or-earlier).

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
| `unknown` | No vehicle is currently en route (no real-time passage for this line and direction) |
| `unavailable` | The last refresh failed: the API could not be reached (network or API error) |

### Attributes

| Attribute | Description |
|---|---|
| `current_passage` | ISO timestamp of the **next** vehicle (exact arrival time) |
| `next_passage` | ISO timestamp of the **second** upcoming vehicle |
| `next_passage_minutes` | Minutes until the second vehicle |
| `latitude` / `longitude` | Stop GPS coordinates |
| `stop_name_fr` | Stop name in French |
| `stop_name_nl` | Stop name in Dutch |
| `destination` | Current real-time destination, in your chosen language (a short-turn destination appears here); falls back to the canonical destination when there is no real-time passage |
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

A custom card that lists several lines in one table, sorted by next arrival, with the official line colors, the metro/tram/bus icon, the minutes until the next two vehicles, their clock times and the service messages. With a walking time it also tells you whether you can still catch the vehicle, with a red, orange or green status on the transport icon.

#### How the card is installed

Nothing to copy and no resource to add by hand — the card comes with the integration (since v2.4.5):

1. Install or update **STIB/MIVB** (Marketplace/HACS → Install/Update, or copy `custom_components/stib_mivb` — which contains `www/stib-mivb-card.js` — into your `custom_components` folder) and restart Home Assistant.
2. When the integration starts it serves the card at `/stib_mivb/stib-mivb-card.js` and adds `/stib_mivb/stib-mivb-card.js?v=<version>` (the integration version, for example `?v=2.5.1`) to **Settings → Dashboards → ⋮ → Resources** as a **JavaScript module**. The `?v=` suffix changes with every release, so the browser and Home Assistant's service worker fetch the new file after an update instead of a cached old copy; an existing resource entry is updated to the new version automatically at setup.
3. Reload the dashboard with Ctrl+Shift+R.

You can check the result in **Settings → Dashboards → ⋮ → Resources**: one entry `/stib_mivb/stib-mivb-card.js?v=<version>` should be listed as a JavaScript module. If you remove it there, reloading the integration adds it back.

#### Upgrading from v2.4.4 or earlier

Earlier versions did not ship the card: you copied `www/stib-mivb-card.js` from the repository to `/config/www/stib-mivb-card.js` and added a `/local/stib-mivb-card.js` resource by hand. What changed:

| | v2.4.4 and earlier | v2.4.5 and later |
|---|---|---|
| Card file | copied by hand to `/config/www/stib-mivb-card.js` | bundled at `custom_components/stib_mivb/www/stib-mivb-card.js` |
| URL the card is served from | `/local/stib-mivb-card.js` | `/stib_mivb/stib-mivb-card.js?v=<version>` |
| Dashboard resource | added by hand in **Settings → Dashboards → Resources** | added automatically at setup |
| Card updated by a Marketplace/HACS update | no — copied again by hand | yes |

The migration is automatic:

1. Update the integration (Marketplace/HACS **Update**, or replace `custom_components/stib_mivb`) and restart Home Assistant.
2. On startup the integration finds your existing `/local/stib-mivb-card.js` resource (also with a `?v=…` suffix) and changes its URL in place to `/stib_mivb/stib-mivb-card.js?v=<version>`. If there are several entries pointing at this card (a leftover `/local` one, the unversioned bundled URL, a manually added `?v=`), the extras are removed so the card is loaded once. Your card configuration (`type: custom:stib-mivb-card`) stays the same.
3. Reload the dashboard with Ctrl+Shift+R.
4. Optional: delete `/config/www/stib-mivb-card.js`; it is no longer used.

If your Lovelace resources are defined in YAML (`resources:` under `lovelace:` in `configuration.yaml`), Home Assistant does not let the integration add or change a resource. Add the module yourself and remove the old `/local` entry:

```yaml
lovelace:
  resources:
    - url: /stib_mivb/stib-mivb-card.js?v=2.5.1   # bump ?v= when you update the integration
      type: module
```

YAML-defined resources are not updated by the integration, so change the `?v=` value (or hard-reload with Ctrl+Shift+R) after an update so the browser fetches the new file.

**Safe to use.** A dashboard card is JavaScript that runs inside your Home Assistant session, so only install one you have read. This card makes **no network request**, stores nothing in the browser and does not run text as code: it only reads the states of your sensors and draws a table. Because the card now comes with the integration (see above), a Marketplace/HACS update replaces it together with the integration; the header of the card file lists the changes as `CHANGE n` comments if you want to review it first.  

**Language.** Texts follow the Home Assistant language (French, Dutch or English). Force one with `language: fr`, `nl` or `en`.  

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
| `thresholds` | red, orange, green with a walking time; none without | Colors by how soon you must leave (with a walking time) or by how soon the vehicle comes (without). A list of `max` (minutes) and `color`, see [Colors and status](#colors-and-status) |
| `status_on` | `icon` | Where the status color goes: `icon` (the transport icon changes color) or `dot` (a small colored dot before the time) |
| `layout` | `auto` | `auto` (columns on a wide card, stacked on a narrow one, and the Due at column is dropped when narrow), `columns` (a separate Walk column, always) or `stacked` (the walking time and the verdict go under the destination, always) |
| `stack_below` | `480` | Width in pixels under which `layout: auto` switches to stacked. `0` never switches |
| `late_last` | `true` | With a walking time, lines you can still catch come first (ordered by when you must leave) and the ones you cannot catch go to the bottom. `false` keeps the plain order by arrival |
| `show_header` | `true` | `false` hides the column headers (Line, Towards, Due in) |
| `next_layout` | `below` | Where the following vehicle goes: `below` (a smaller line "then 14 min" under the first) or `inline` (side by side) |
| `walk_from` | `zone.home` | Zone, person or device tracker (with latitude and longitude) the walk to the stop starts from. Giving it switches the walk feature on |
| `walk_minutes` | none | Fixed walking time to the stop, in minutes. Wins over the distance and over `walk_entity` |
| `walk_entity` | none | A sensor whose state is the walking minutes (for example a travel-time sensor) |
| `walk_speed` | `4.8` | Walking speed in km/h, used with the straight-line distance |
| `walk_detour` | `1.3` | Factor for streets being longer than a straight line |
| `walk_buffer` | `1` | Extra minutes of safety margin added to the walking time (time to put your shoes on, cross the street) |
| `show_walk` | `true` | Show the **Walk** column (or the walk line with `layout: stacked`). `false` hides it. `walk: false` does the same, and `walk: true` switches the walk feature on with the distance from `zone.home` |
| `language` | `auto` | `auto` (Home Assistant language), `fr`, `nl` or `en` |
| `max_rows` | all | Show at most this many lines (the soonest ones) |
| `hide_unreachable` | `false` | Hide lines you can no longer catch (needs a walking time) |
| `size` | `normal` | `compact`, `normal` or `large` (large is meant for a wall screen) |
| `time_format` | Home Assistant profile | `24` (23:59) or `12` (11:59 PM) for the "Due at" column |
| `show_messages` | `false` | Show service messages under the table, after a separator, with a small "Service info" title and a tinted box so they read as a remark |
| `show_stop` | `false` | Show the stop name under the destination (useful when mixing stops) |
| `show_type` | `false` | Write "Type" above the icon column |
| `show_icon` | `true` | Show the metro/tram/bus icon column |
| `sort` | `true` | Sort rows by next arrival (with a walking time: see `late_last`); `false` keeps your order |

#### Colors and status

With a walking time, the card colors the **transport icon** (or a small dot with `status_on: dot`) by how many whole minutes you have left before you must leave (the vehicle's minutes, minus the walk, minus the margin):

| Minutes left | Color | Meaning |
|---|---|---|
| 0 or 1 | red | just in time, leave now |
| 2 or 3 | orange | small margin |
| more than 3 | green | no rush |
| none (missed) | grey, the line is dimmed | too late, you will not catch it |

These are the defaults, no setting needed. Without a walking time nothing is colored unless you give `thresholds`; then the minutes of the vehicle are tested instead. Your own `thresholds` always replace the defaults. The first entry that fits wins, starting from the smallest `max`. `color` can be a hex value (`#d32f2f` or `d32f2f`), a color name, `rgb(...)` or a theme variable such as `var(--warning-color)`.

```yaml
type: custom:stib-mivb-card
stop: MADOU
thresholds:
  - max: 2            # 2 minutes or less
    color: "#d32f2f"
  - max: 5
    color: orange
  - max: 15
    color: "var(--success-color)"
```

#### Can I catch it? (walking time)

The card can work out how long you need to walk to the stop and tell you whether to go now, take the next vehicle, or that you are too late. It uses the exact passage times of the first and the second vehicle when the sensor gives them (`current_passage`, `next_passage`), and the rounded minutes otherwise. The card redraws itself every 30 seconds, so the figures stay right even when no sensor changes.

```yaml
type: custom:stib-mivb-card
stop: MADOU
walk_from: person.me     # zone, person or device tracker; default zone.home
walk_buffer: 1           # one minute of margin (the default)
show_due_at: true
```

The walking time is taken, in this order, from `walk_minutes`, from the state of `walk_entity`, or from the straight-line distance between `walk_from` and the stop (multiplied by `walk_detour`, divided by `walk_speed`). An option given on one sensor entry (see [Options per entity](#options-per-entity-all-optional)) wins over the card-level value, in the same order (`walk_minutes`, then `walk_entity`, then `walk_from`). With `walk_from: person.me` the time follows you around, so it is right wherever you are, but it also changes when you are not at home, so the card is then less stable on a shared screen. For a stable and exact time, time the walk once and use `walk_minutes`, or point `walk_entity` at a travel-time sensor.

A new **Walk** column shows the walking time and a verdict for each line (here in English; the card uses your language). With `layout: stacked` the same information sits in small text under the destination instead of a column, which keeps a phone screen readable:
- **leave in 3′** or **leave now**: you can catch the first vehicle.
- **Next one: leave in 4′**: you would miss the first vehicle (it is struck through) and can catch the second one (highlighted).
- **Too late**: you can catch neither of the two. The STIB API only gives two vehicles per line and stop. Add `hide_unreachable: true` to hide such lines.

The verdict is in whole minutes, rounded down, with 3 seconds of tolerance.

#### On a phone

```yaml
type: custom:stib-mivb-card
stop: MADOU
layout: stacked          # walk info under the destination
show_header: false       # no column headers
show_due_at: false       # no clock times
show_messages: true
```

Since v2.4.5, `layout` is `auto` by default: on a card narrower than 480 px the card becomes stacked by itself and drops the "Due at" column, so the settings above are only needed to force the look on a wide card.

The following vehicle is written under the first one ("then 14 min"). When you cannot catch the first one, it is struck through and the following one is shown in bold.

#### Changing buses or metro (a connection)

A stop where you are already standing, for example after a metro ride, needs no walking time. Just do not give any walking option to that card: it then shows the plain passages. Use one card per leg of the trip. First the leg you walk to:

```yaml
type: custom:stib-mivb-card
title: BELGICA
walk_from: zone.school         # walk from the school to the metro
entities:
  - sensor.line_6_belgica_roi_baudouin
```

Then the connection, with no walking option:

```yaml
type: custom:stib-mivb-card
title: HEYSEL
entities:
  - sensor.line_83_heysel_val_maria
  - sensor.line_7_heysel_vanderkindere
```

The walking time can also be given for one sensor only, with `walk_minutes`, `walk_entity` or `walk_from` in its entry (see [Options per entity](#options-per-entity-all-optional)); it overrides the card-level value for that line.

The distance is an estimate, not a route. Use `walk_minutes` if you know the real time.

#### A wall screen or a short list

```yaml
type: custom:stib-mivb-card
stop: MADOU
size: large              # compact | normal | large
max_rows: 4              # only the four soonest lines
walk_minutes: 5
hide_unreachable: true
```

#### Options per entity (all optional)

| Option | Description |
|---|---|
| `entity` | The sensor entity ID |
| `type` | Override the icon: `bus`, `tram` or `subway` |
| `color` | Override the badge color (hex, e.g. `F28A00`) |
| `text_color` | Override the badge text color |
| `line` | Override the line number shown in the badge |
| `destination` | Override the destination text |
| `walk_minutes` | Fixed walking time for this line at this stop, in minutes (overrides the card-level walking options) |
| `walk_entity` | Sensor whose state is the walking minutes for this line (overrides the card-level value) |
| `walk_from` | Zone, person or device tracker to measure the distance from for this line (overrides the card-level value) |

#### How the times are calculated

- **Due in**: the first value is the sensor state (minutes to the next vehicle). The second is computed in the browser from `next_passage`. The card redraws itself every 30 seconds and also when a sensor updates, and with `current_passage` and `next_passage` it works from the exact times, so the minutes stay right between two polls of the API.  
- **Due at**: the first time is the sensor's `current_passage`; the second is `next_passage`. If `current_passage` is missing, the first time is estimated from the minutes and can be off by about a minute.  

---

## Development

The card has no build step: `custom_components/stib_mivb/www/stib-mivb-card.js` is the file. The places added to the original card are marked with `CHANGE n` comments in its header, and the card version is noted there too (5.2.3 in this release). Check the JavaScript syntax with `node --check custom_components/stib_mivb/www/stib-mivb-card.js` and the Python with `python3 -m py_compile custom_components/stib_mivb/*.py`. The repository has no automated test suite. Planned improvements (and the measurements behind them) are listed in [docs/next-enhancements.md](docs/next-enhancements.md).

## Changelog

### v2.5.1

- **Cache busting for the dashboard card.** The Lovelace resource URL now carries the integration version (`/stib_mivb/stib-mivb-card.js?v=<version>`). An existing resource — unversioned bundled URL, older `?v=` value, or legacy `/local/stib-mivb-card.js` — is updated to the new version at setup, so after an update the browser and Home Assistant's service worker fetch the new card instead of serving a cached old copy.
- Duplicate resource entries pointing at this card are collapsed to a single entry at setup, so the card is not requested twice.

### v2.5.0

**Integration**

- **A failed refresh now makes the sensors `unavailable`.** When the real-time download fails (network or API error, or the download stops before all rows are in), the previous waiting-times cache is kept instead of being replaced with partial data, the coordinator update fails and the sensors show `unavailable` until the next successful refresh — instead of every sensor silently showing `unknown`. (`api.py`, `__init__.py`)
- **`destination` is the real-time destination.** The attribute now shows the destination of the next real-time passage (short-turns included, in the language chosen at setup) and falls back to the canonical destination from the static timetable when there is no real-time data. Sensor names and unique IDs still use the canonical destination. (`sensor.py`)

**Card (`stib-mivb-card.js`, v5.2.3)**

Compared with the previous card in this repository (v2.4.5), the card adds:

- A walking time to the stop and a verdict per line: "leave in 3′", "Next one: leave in 4′" (the first vehicle is struck through, the second highlighted) or "Too late". The walking time comes from `walk_minutes`, `walk_entity`, or the distance from `walk_from` (`walk_speed`, `walk_detour`), with `walk_buffer` minutes of margin. All of these can also be set per entity in `entities:`.
- Colours by time left: `thresholds` (smallest `max` that fits wins) and `status_on: icon` (default) or `dot`. With a walking time the defaults are red / orange / green and grey + dimmed for "too late"; lines you can still catch come first (`late_last`).
- French, Dutch and English card texts (`language`, default: the Home Assistant language).
- Exact timing from `current_passage` and `next_passage`, and a redraw every 30 seconds.
- Phone-friendly layout: `layout: auto|columns|stacked`, `stack_below`, `show_header`; the following vehicle as "then 14 min" (`next_layout: below|inline`); a tinted service-message box.
- Display options `max_rows`, `hide_unreachable`, `size`.
- Visual editor: list of sensors with a walking time per line, the new options, and French labels when Home Assistant is in French.
- Safety: all text is escaped, colours are validated, the icon is chosen from a fixed list, and the file is wrapped so it can be loaded twice without a SyntaxError.

All options are described in the [Lovelace card](#lovelace-card) section.

### v2.4.5

- The dashboard card ships with the integration (`custom_components/stib_mivb/www/stib-mivb-card.js`), is served at `/stib_mivb/stib-mivb-card.js` and registered as a Lovelace resource at setup; an existing `/local/stib-mivb-card.js` resource is migrated automatically.
- `manifest.json`: `http` declared as a dependency and `lovelace` as an after-dependency (hassfest).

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
- **"Custom element doesn't exist: stib-mivb-card"** — the resource is not loaded. Open **Settings → Dashboards → ⋮ → Resources** and check that a single entry `/stib_mivb/stib-mivb-card.js?v=<version>` is listed as a JavaScript module; reloading the integration re-adds it. Then reload the dashboard with Ctrl+Shift+R. If you use YAML-defined resources, add the module in `configuration.yaml` as shown in [Upgrading from v2.4.4 or earlier](#upgrading-from-v244-or-earlier).  
- **The card still looks like the old version after an update** — the browser or its service worker served a cached copy. After updating, reload the integration (the resource URL gets the new `?v=` value). If an old copy is still shown, hard-reload with Ctrl+Shift+R, or clear it in DevTools → Application → Service Workers → Update / Unregister and reload.  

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

