# Next enhancements

Open items from the code review of v2.5.1. Ordered by impact; numbers in brackets
are measurements taken against the live STIB Open Data API (December 2026) and
the repository code, so they can be re-checked when the items are implemented.

---

## 1. Stop downloading the whole network every 30 seconds

`StibMivbApiClient.refresh_waiting_times_cache()` (`api.py`) paginates the
complete `WaitingTimes` dataset on every coordinator refresh: **3 175 rows in 4
requests, 1.09 MB per refresh**. At the default 30 s that is 11 520 requests and
about 3.1 GB per day per Home Assistant instance, regardless of how many stops
are monitored (the docstring claiming "1 request per refresh" is wrong).

The endpoint supports server-side filtering (verified live):

```
GET .../rt/WaitingTimes?where=pointid in ("2306","2531","1780")&limit=1000
→ 4 rows, 1.5 KB, 1 request
```

What to do:

- Collect the bare point IDs of all configured stop groups
  (`_normalize_point_id` — the RT data only contains bare IDs; suffixed IDs
  return 0 rows), chunk them (~50 per request) and query with
  `where=pointid in ("…","…")`.
- Keep the "only replace the cache after a complete download" rule (v2.5.0).
- Not affected: service messages (`TravellersInformation`, 248 rows, 3 pages
  every 5 min) are small enough.

## 2. Group `passingtimes` per destination/direction

`get_waiting_times_for_group()` (`api.py`) reads `passing_times[0]` as the next
vehicle and `passing_times[1]` as the following one, and uses the destination of
`passing_times[0]` for the whole row.

- **181 of 3 174 rows (5.7%)** mix different destinations inside one row
  (e.g. stop 2370 line 86: `MACHTENS` then `QUATRE VENTS`): the card's second
  "Due in" then belongs to another branch.
- **1 244 of 6 042 passages (20.6%)** carry a destination string that is not a
  canonical `stopsByLine` destination (variants and abbreviations such as
  `WESTLAND SHOP.` vs `WESTLAND SHOPPING`), so a variant vehicle's minutes can
  be credited to the canonical sensor of another branch.

What to do: group a row's passages by destination (or by direction), and take
the first two entries of the matching group; do not mix groups. Consider
exposing the destination of the first passage separately.

## 3. Direction resolution is ambiguous; some lines have no sensor

`stopsByLine` has 148 rows (74 lines × 2 directions) with points mixing bare
(`2306`) and suffixed (`2616B`) IDs; the index is built under both forms.

- **64 of 3 019 matched RT rows** resolve to two candidate directions for the
  same line at the same stop — `get_waiting_times_for_group()` keeps the first
  index entry, so the direction (and therefore the sensor) can be wrong.
- **155 of 3 174 RT rows (5.1%)** have no `stopsByLine` entry at all → no
  skeleton entry → no sensor, silently (the "add from rt" fallback in
  `__init__.py` has no matching sensor created at setup).

What to do: prefer the direction implied by the passage's destination group
(item 2), only fall back to the index; log unmatched rows and optionally create
sensors for them (needs a stable canonical destination).

## 4. Rate limiting: retry and back-off

There is no retry and no `Retry-After` handling. A test against the anonymous
API hit HTTP 429 after ~10 rapid requests and needed a 34 s wait. With the
filtered fetch of item 1 the request count drops by orders of magnitude, but a
429/5xx should still back off (exponential, honour `Retry-After`) instead of
failing the whole update. Keep the `UpdateFailed` behaviour from v2.5.0.

## 5. Re-authentication and API key error classification

- `get_stop_details()` catches every exception and returns `{}`, so the config
  flow cannot tell "invalid API key" (401/403) from "network unreachable":
  `except aiohttp.ClientError` in `config_flow.py` never fires.
- Setup raises `ConfigEntryNotReady` for both (retry forever on a rotated key);
  use `ConfigEntryAuthFailed` on 401/403 and ship a reauth flow
  (`async_step_reauth` / `async_step_reauth_confirm`). There is no UI to change
  the key otherwise (a previous attempt was reverted).
- Connectivity is probed with the hard-coded stop ID `"2935"` (Jupiter); use a
  cheap query that does not depend on one stop still existing.
- Let a timeout count as a connection error and show "cannot connect" in the
  options flow when the stop catalogue download fails.

## 6. Options flow

- **Add another stop** re-downloads the whole stop catalogue (2 432 stops, 25
  requests at `limit=100`) every time the flow is opened. Cache it in `Store`
  like the line info (weekly refresh).
- There is no way to **remove a stop**; a "Remove a stop" action next to "Add
  another stop" is needed.
- Stop groups live in `entry.data`, the scan interval in `entry.options`; saving
  the options writes the entry data and then calls `async_create_entry`, which
  triggers two reloads. Store both in one place or update once.
- `StibMivbOptionsFlow(config_entry)` still passes the entry to `__init__`; the
  current HA shape is `async_get_options_flow(config_entry) -> Handler()` using
  `self.config_entry` in steps (works today, cleanup).

## 7. Entity attributes and state class

- Every state write carries `point_ids` (list) and `messages` (list) and the
  recorder stores all attributes; with N sensors × 2 880 polls/day this grows
  the database. Move `point_ids` out of the attributes or shorten the payload.
- `SensorStateClass.MEASUREMENT` on "minutes until arrival" produces meaningless
  long-term statistics; drop it.
- `unique_id` includes `point_ids[0]` (API-ordered): fine today because the
  list is frozen in the config entry, but `min(point_ids)` would be safer.

## 8. Card

- `set hass` rebuilds the whole `innerHTML` on every Home Assistant state
  change (any entity). Diff/compare the states of the entities the card uses
  and skip the rebuild when nothing card-related changed.
- `thresholds` in the visual editor uses the generic `object` selector, which is
  awkward for a list of `{max, color}`; a small custom editor row would be
  better (YAML remains the practical place for now).
- Optional: per-entity `walk_buffer`.

## 9. Tests and CI

The repository has no automated test suite (removed from the README). The
checks used during the v2.5.x work can be turned into permanent ones, none
needing Home Assistant:

- `card.test.js` — load the card in a small stub DOM/HA state and check the
  table: verdicts, tolerance, i18n, thresholds, colour sanitising, escaping,
  discovery, per-entity walk options, double-load safety.
- `test_card_register.py` — stub the Lovelace resources collection and check
  the versioned URL, migration of the legacy `/local` entry, duplicate removal,
  YAML mode, error swallowing.
- `test_api.py` — stub `_get` and check the full/partial/failed WaitingTimes
  cache rules (needs only `aiohttp`, not Home Assistant).
- `test_coordinator_sensor.py` — stub the coordinator client and check
  `UpdateFailed` on failure, rt destination and canonical fallback.

Then add a `tests` job to `.github/workflows/validate.yml`.
