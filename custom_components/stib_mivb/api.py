"""STIB/MIVB API client."""
from __future__ import annotations

import asyncio
import csv
import io
import json
import logging
import zipfile
from datetime import datetime
from typing import Any

import aiohttp

from .const import (
    API_GTFS_STATIC,
    API_KEY_HEADER,
    API_STOP_DETAILS,
    API_STOPS_BY_LINE,
    API_TRAVELLERS_INFO,
    API_WAITING_TIMES,
    LANGUAGE_FRENCH,
)

_LOGGER = logging.getLogger(__name__)


def _maybe_parse_json(value: Any) -> Any:
    """Parse a value that might be a JSON string."""
    if isinstance(value, str):
        try:
            return json.loads(value)
        except (json.JSONDecodeError, ValueError):
            return value
    return value


def _normalize_point_id(pid: str) -> str:
    """
    Strip trailing letter suffix from a point ID.

    The stop catalogue and stopsByLine use suffixed IDs (e.g. "5153F", "2934A")
    while the real-time WaitingTimes API returns bare numeric IDs ("5153", "2934").
    Normalising to the bare form allows cross-referencing between the two.
    """
    return pid.rstrip("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz")


# GTFS route_type -> icon-friendly line type
_ROUTE_TYPES = {"0": "tram", "1": "subway", "3": "bus"}


def _as_list(value: Any) -> list:
    """Return value as a list (parsing JSON text if needed), else []."""
    value = _maybe_parse_json(value)
    return value if isinstance(value, list) else []


def _parse_routes(data: bytes) -> dict[str, dict]:
    """Extract { line_number: {color, text color, type} } from a GTFS zip."""
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        raw = zf.read("routes.txt").decode("utf-8-sig")
    info: dict[str, dict] = {}
    for row in csv.DictReader(io.StringIO(raw)):
        line = str(row.get("route_short_name", "")).strip()
        if not line:
            continue
        info.setdefault(
            line,
            {
                "line_color": (row.get("route_color") or "").strip(),
                "line_text_color": (row.get("route_text_color") or "").strip(),
                "line_type": _ROUTE_TYPES.get(
                    str(row.get("route_type", "")).strip(), "bus"
                ),
            },
        )
    return info


def _pick_text(texts: list[dict], language: str) -> str:
    """Join the text blocks of a message in the requested language."""
    parts = []
    for block in texts:
        text = (
            block.get(language) or block.get("en") or block.get("fr") or block.get("nl")
        )
        if text:
            parts.append(str(text).strip())
    return " ".join(parts)


class StibMivbApiClient:
    """API client for STIB/MIVB open data."""

    def __init__(self, session: aiohttp.ClientSession, api_key: str) -> None:
        """Initialise the client."""
        self._session = session
        self._headers = {API_KEY_HEADER: api_key}
        # Full stop catalogue: { stop_id: {name_fr, name_nl, latitude, longitude} }
        self._stop_cache: dict[str, dict] = {}
        # Canonical destinations: { line_id: [{direction, dest_fr, dest_nl}] }
        self._line_dest_cache: dict[str, list[dict]] = {}
        # Line colors/types from the GTFS feed: { "92": {line_color, line_text_color, line_type} }
        self.line_info: dict[str, dict] = {}
        # Service messages from TravellersInformation (parsed, see refresh_messages)
        self._messages: list[dict] = []

    async def _get(self, url: str, params: dict | None = None) -> dict:
        """Make a GET request and return the JSON response."""
        try:
            async with self._session.get(
                url,
                params=params,
                headers=self._headers,
                timeout=aiohttp.ClientTimeout(total=15),
            ) as resp:
                resp.raise_for_status()
                return await resp.json(content_type=None)
        except aiohttp.ClientError as err:
            _LOGGER.error("Error fetching %s: %s", url, err)
            raise

    # ── Catalogue ────────────────────────────────────────────────────────────

    async def load_catalogue(self) -> None:
        """
        Download the full stop catalogue (~2445 stops) via pagination and
        store it in self._stop_cache.  Safe to call multiple times — a
        populated cache is never re-fetched.
        """
        if self._stop_cache:
            return

        _LOGGER.debug("Downloading full stop catalogue…")
        PAGE = 100
        offset = 0
        catalogue: dict[str, dict] = {}

        while True:
            try:
                data = await self._get(
                    API_STOP_DETAILS,
                    params={"limit": PAGE, "offset": offset},
                )
            except Exception as err:  # noqa: BLE001
                _LOGGER.warning(
                    "Catalogue fetch failed at offset %d: %s", offset, err
                )
                break

            results = data.get("results", [])
            total = data.get("total_count", 0)

            for row in results:
                sid = str(row.get("id", ""))
                if not sid:
                    continue
                name = _maybe_parse_json(row.get("name", {}))
                coords = _maybe_parse_json(row.get("gpscoordinates", {}))
                name_fr = name.get("fr", sid) if isinstance(name, dict) else str(name)
                name_nl = name.get("nl", name_fr) if isinstance(name, dict) else str(name)
                lat = coords.get("latitude") if isinstance(coords, dict) else None
                lon = coords.get("longitude") if isinstance(coords, dict) else None
                catalogue[sid] = {
                    "name_fr": name_fr,
                    "name_nl": name_nl,
                    "latitude": lat,
                    "longitude": lon,
                }

            offset += len(results)
            _LOGGER.debug("Catalogue: %d/%d stops loaded", offset, total)

            if not results or offset >= total:
                break

        _LOGGER.debug("Catalogue complete – %d stops loaded", len(catalogue))
        self._stop_cache = catalogue

    def search_stops(self, query: str, language: str = LANGUAGE_FRENCH) -> dict[str, dict]:
        """
        Search the cached catalogue for stops whose name contains `query`
        (case-insensitive).  Groups results by display name so that stops
        sharing a name (different physical platforms) are merged.

        Returns:
          {
            "FOREST NATIONAL": {
              "name_fr": "FOREST NATIONAL",
              "name_nl": "VORST NATIONAAL",
              "point_ids": ["2616B", "2732", "2953"],
              "latitude": 50.809...,   # from first matched point
              "longitude": 4.323...,
            },
            ...
          }
        """
        query_lower = query.strip().lower()
        grouped: dict[str, dict] = {}

        for sid, details in self._stop_cache.items():
            name_fr = details.get("name_fr", "")
            name_nl = details.get("name_nl", "")

            # Search in both languages
            if query_lower not in name_fr.lower() and query_lower not in name_nl.lower():
                continue

            # Group key is the display name in the chosen language
            group_key = name_fr if language == LANGUAGE_FRENCH else name_nl

            if group_key not in grouped:
                grouped[group_key] = {
                    "name_fr": name_fr,
                    "name_nl": name_nl,
                    "point_ids": [],
                    "latitude": details.get("latitude"),
                    "longitude": details.get("longitude"),
                }
            grouped[group_key]["point_ids"].append(sid)

        return dict(sorted(grouped.items()))

    # ── Waiting times ────────────────────────────────────────────────────────

    async def refresh_waiting_times_cache(self) -> None:
        """
        Download the full real-time WaitingTimes dataset (all lines, all stops)
        in a single paginated fetch and store it in self._rt_cache.

        This is called once per coordinator refresh cycle instead of making one
        request per line or per point ID.  All per-stop filtering is then done
        client-side against this cache — so the total API cost is 1 request per
        refresh regardless of how many stops or lines are monitored.

        The cache is replaced only when the whole dataset was downloaded. On a
        network or API error the previous cache is kept (so the last known data
        stays usable) and the error is raised so the coordinator marks the
        update as failed and the sensors become unavailable.
        """
        PAGE = 1000  # maximise rows per request to minimise round-trips
        offset = 0
        cache: dict[str, list[dict]] = {}  # { bare_point_id: [row, ...] }

        _LOGGER.debug("Refreshing full WaitingTimes cache…")

        while True:
            try:
                data = await self._get(
                    API_WAITING_TIMES,
                    params={"limit": PAGE, "offset": offset},
                )
            except Exception as err:  # noqa: BLE001
                _LOGGER.warning(
                    "WaitingTimes fetch failed at offset %d: %s", offset, err
                )
                raise

            results = data.get("results", [])
            total = data.get("total_count", 0)

            for row in results:
                pid = str(row.get("pointid", ""))
                bare = _normalize_point_id(pid)
                # Index under both the returned ID and its bare form
                for key in {pid, bare}:
                    cache.setdefault(key, []).append(row)

            offset += len(results)
            _LOGGER.debug("WaitingTimes cache: %d/%d rows loaded", offset, total)

            if offset >= total:
                break
            if not results:
                raise ValueError(
                    f"WaitingTimes returned no rows at offset {offset} of {total}"
                )

        _LOGGER.debug("WaitingTimes cache complete — %d point IDs indexed", len(cache))
        self._rt_cache: dict[str, list[dict]] = cache

    def get_waiting_times_for_group(
        self, point_ids: list[str]
    ) -> list[dict]:
        """
        Filter the in-memory WaitingTimes cache for a stop group's point IDs.

        Must be called after refresh_waiting_times_cache().  No network I/O.

        Returns a list of:
          {
            "line_id": str,
            "direction": str,
            "rt_dest_fr": str,
            "rt_dest_nl": str,
            "minutes": int | None,
            "current_passage": str | None,
            "next_passage": str | None,
            "point_id": str,
          }
        """
        rt_cache = getattr(self, "_rt_cache", {})
        pid_index = getattr(self, "_point_to_lines", {})

        # Collect all rows from the cache that match any of our point IDs
        all_point_id_forms: set[str] = set(point_ids) | {_normalize_point_id(p) for p in point_ids}
        rows: list[tuple[str, dict]] = []  # (original_pid, row)
        seen_rows: set[int] = set()
        for pid in all_point_id_forms:
            for row in rt_cache.get(pid, []):
                rid = id(row)
                if rid not in seen_rows:
                    seen_rows.add(rid)
                    rows.append((pid, row))

        # Merge into one entry per (line_id, direction)
        merged: dict[tuple, dict] = {}

        for row_pid, row in rows:
            line_id = str(row.get("lineid", ""))
            passing_times = _maybe_parse_json(row.get("passingtimes", []))
            if not isinstance(passing_times, list) or not passing_times:
                continue

            first = passing_times[0]
            destination = first.get("destination", {})
            dest_fr = destination.get("fr", "") if isinstance(destination, dict) else str(destination)
            dest_nl = destination.get("nl", dest_fr) if isinstance(destination, dict) else str(destination)
            expected = first.get("expectedArrivalTime")
            minutes = self._minutes_until(expected)
            next_passage = passing_times[1].get("expectedArrivalTime") if len(passing_times) > 1 else None

            # Resolve direction from the static index
            direction = ""
            for lookup_pid in (row_pid, _normalize_point_id(row_pid)):
                for entry in pid_index.get(lookup_pid, []):
                    if entry["line_id"] == line_id:
                        direction = entry["direction"]
                        break
                if direction:
                    break

            key = (line_id, direction)
            existing = merged.get(key)
            if existing is None or (
                minutes is not None
                and (existing["minutes"] is None or minutes < existing["minutes"])
            ):
                merged[key] = {
                    "line_id": line_id,
                    "direction": direction,
                    "rt_dest_fr": dest_fr,
                    "rt_dest_nl": dest_nl,
                    "minutes": minutes,
                    "current_passage": expected,
                    "next_passage": next_passage,
                    "point_id": row_pid,
                }

        return list(merged.values())

    # ── Lines serving a set of point IDs ────────────────────────────────────

    async def get_lines_for_points(self, point_ids: list[str]) -> dict[str, list[dict]]:
        """
        Discover all lines that serve any of the given point IDs by scanning
        the full stopsByLine dataset.

        The stopsByLine endpoint does not support filtering by point ID, so we
        fetch ALL lines (paginated) once and build a local index.  Results are
        cached on the client instance.

        Returns:
          {
            "54": [
              {"dest_fr": "FOREST (BERVOETS)", "dest_nl": "VORST (BERVOETS)", "direction": "Suburb"},
              {"dest_fr": "TRONE",              "dest_nl": "TROON",            "direction": "City"},
            ],
            "82": [...],
            ...
          }
          — containing only lines whose route includes at least one of point_ids.
        """
        import asyncio

        # Build the full point→lines index if not already done
        if not hasattr(self, "_point_to_lines"):
            self._point_to_lines: dict[str, list[dict]] = {}
            await self._build_point_to_lines_index()

        result: dict[str, list[dict]] = {}
        for pid in point_ids:
            for entry in self._point_to_lines.get(pid, []):
                line_id = entry["line_id"]
                if line_id not in result:
                    result[line_id] = []
                # Avoid duplicates
                direction_entry = {
                    "dest_fr": entry["dest_fr"],
                    "dest_nl": entry["dest_nl"],
                    "direction": entry["direction"],
                }
                if direction_entry not in result[line_id]:
                    result[line_id].append(direction_entry)

        return result

    async def _build_point_to_lines_index(self) -> None:
        """
        Download all entries from stopsByLine (paginated) and build
        self._point_to_lines: { point_id: [{line_id, dest_fr, dest_nl, direction}] }
        """
        _LOGGER.debug("Building point→lines index from stopsByLine…")
        PAGE = 100
        offset = 0
        index: dict[str, list[dict]] = {}

        while True:
            try:
                data = await self._get(
                    API_STOPS_BY_LINE,
                    params={"limit": PAGE, "offset": offset},
                )
            except Exception as err:  # noqa: BLE001
                _LOGGER.warning("stopsByLine fetch failed at offset %d: %s", offset, err)
                break

            results = data.get("results", [])
            total = data.get("total_count", 0)

            for row in results:
                line_id = str(row.get("lineid", ""))
                direction = row.get("direction", "")
                destination = _maybe_parse_json(row.get("destination", {}))
                dest_fr = destination.get("fr", "") if isinstance(destination, dict) else str(destination)
                dest_nl = destination.get("nl", dest_fr) if isinstance(destination, dict) else str(destination)
                points = _maybe_parse_json(row.get("points", []))
                if not isinstance(points, list):
                    continue

                for pt in points:
                    pid = str(pt.get("id", "")) if isinstance(pt, dict) else str(pt)
                    if not pid:
                        continue
                    entry = {
                        "line_id": line_id,
                        "dest_fr": dest_fr,
                        "dest_nl": dest_nl,
                        "direction": direction,
                    }
                    # Index under the original ID (e.g. "5153F") AND the bare
                    # numeric form ("5153") so that lookups work regardless of
                    # which variant the caller has.
                    for key in {pid, _normalize_point_id(pid)}:
                        if key not in index:
                            index[key] = []
                        if entry not in index[key]:
                            index[key].append(entry)

            offset += len(results)
            _LOGGER.debug("stopsByLine index: %d/%d rows processed", offset, total)

            if not results or offset >= total:
                break

        _LOGGER.debug("Point→lines index built: %d point IDs indexed", len(index))
        self._point_to_lines = index

    # ── Canonical line destinations ──────────────────────────────────────────

    async def get_line_destinations(self, line_id: str) -> list[dict]:
        """
        Return the canonical destinations for a line from stopsByLine.

        Uses a per-instance cache so repeated calls for the same line are free.

        Returns a list of:
          { "direction": str, "dest_fr": str, "dest_nl": str }
        """
        if line_id in self._line_dest_cache:
            return self._line_dest_cache[line_id]

        try:
            data = await self._get(
                API_STOPS_BY_LINE, params={"where": f"lineid={line_id}"}
            )
            results = data.get("results", [])
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("Could not fetch destinations for line %s: %s", line_id, err)
            return []

        destinations: list[dict] = []
        for row in results:
            direction = row.get("direction", "")
            destination = _maybe_parse_json(row.get("destination", {}))
            dest_fr = destination.get("fr", "") if isinstance(destination, dict) else str(destination)
            dest_nl = destination.get("nl", dest_fr) if isinstance(destination, dict) else str(destination)
            destinations.append({
                "direction": direction,
                "dest_fr": dest_fr,
                "dest_nl": dest_nl,
            })

        self._line_dest_cache[line_id] = destinations
        _LOGGER.debug(
            "Canonical destinations for line %s: %s",
            line_id,
            [(d["direction"], d["dest_fr"]) for d in destinations],
        )
        return destinations

    # ── Single stop detail (used for API key validation) ─────────────────────

    async def get_stop_details(self, stop_id: str) -> dict:
        """Return details for a single stop — used to validate the API key."""
        try:
            data = await self._get(API_STOP_DETAILS, params={"where": f"id={stop_id}"})
            results = data.get("results", [])
            if not results:
                return {}
            row = results[0]
            name = _maybe_parse_json(row.get("name", {}))
            coords = _maybe_parse_json(row.get("gpscoordinates", {}))
            name_fr = name.get("fr", stop_id) if isinstance(name, dict) else str(name)
            name_nl = name.get("nl", name_fr) if isinstance(name, dict) else str(name)
            return {
                "name_fr": name_fr,
                "name_nl": name_nl,
                "latitude": coords.get("latitude") if isinstance(coords, dict) else None,
                "longitude": coords.get("longitude") if isinstance(coords, dict) else None,
            }
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("Could not fetch details for stop %s: %s", stop_id, err)
            return {}

    # ── Line colors / types (GTFS routes.txt) ────────────────────────────────

    async def load_line_info(self) -> None:
        """
        Download the GTFS feed and keep only the small line table in
        self.line_info.  The feed is a large zip, so callers should cache the
        result (see __init__.py).  Failures are logged and leave the table
        empty — sensors then simply omit the color/type attributes.
        """
        if self.line_info:
            return
        try:
            async with self._session.get(
                API_GTFS_STATIC,
                headers=self._headers,
                timeout=aiohttp.ClientTimeout(total=300),
            ) as resp:
                resp.raise_for_status()
                data = await resp.read()
            loop = asyncio.get_running_loop()
            self.line_info = await loop.run_in_executor(None, _parse_routes, data)
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("Could not load line colors/types from GTFS: %s", err)
            return
        _LOGGER.debug("Line info loaded for %d lines", len(self.line_info))

    def get_line_info(self, line_id: str) -> dict:
        """Return {line_color, line_text_color, line_type} for a line, or {}."""
        return self.line_info.get(str(line_id), {})

    # ── Service messages (TravellersInformation) ─────────────────────────────

    async def refresh_messages(self) -> None:
        """
        Download all current service messages (a few hundred rows) and keep a
        parsed copy.  On any failure the previous messages are kept.
        """
        PAGE = 100
        offset = 0
        messages: list[dict] = []

        try:
            while True:
                data = await self._get(
                    API_TRAVELLERS_INFO, params={"limit": PAGE, "offset": offset}
                )
                results = data.get("results", [])
                total = data.get("total_count", 0)

                for row in results:
                    texts: list[dict] = []
                    for block in _as_list(row.get("content")):
                        if isinstance(block, dict):
                            texts.extend(
                                t for t in _as_list(block.get("text")) if isinstance(t, dict)
                            )
                    if not texts:
                        continue
                    messages.append(
                        {
                            "id": str(row.get("id", "")),
                            "lines": {
                                str(x.get("id"))
                                for x in _as_list(row.get("lines"))
                                if isinstance(x, dict) and x.get("id") is not None
                            },
                            "points": {
                                _normalize_point_id(str(x.get("id")))
                                for x in _as_list(row.get("points"))
                                if isinstance(x, dict) and x.get("id") is not None
                            },
                            "priority": row.get("priority"),
                            "texts": texts,
                        }
                    )

                offset += len(results)
                if not results or offset >= total:
                    break
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("TravellersInformation refresh failed: %s", err)
            return

        self._messages = messages
        _LOGGER.debug("Service messages loaded: %d", len(messages))

    def get_messages(
        self, line_id: str, point_ids: list[str], language: str
    ) -> list[str]:
        """
        Return the message texts that apply to one line at one stop group.

        A message applies when it names this line (or no line at all) AND one
        of this stop's points (or no point at all).  Messages that name neither
        a line nor a point are network-wide and are skipped.
        """
        bare = {_normalize_point_id(p) for p in point_ids}
        out: list[str] = []
        for msg in self._messages:
            if msg["lines"] and str(line_id) not in msg["lines"]:
                continue
            if not msg["lines"] and not msg["points"]:
                continue
            if msg["points"] and not (msg["points"] & bare):
                continue
            text = _pick_text(msg["texts"], language)
            if text and text not in out:
                out.append(text)
        return out

    # ── Helpers ───────────────────────────────────────────────────────────────

    @staticmethod
    def _minutes_until(iso_timestamp: str | None) -> int | None:
        """Return whole minutes from now until the given ISO timestamp."""
        if not iso_timestamp:
            return None
        try:
            arrival = datetime.fromisoformat(iso_timestamp)
            now = datetime.now(tz=arrival.tzinfo)
            delta = (arrival - now).total_seconds()
            return max(0, int(delta // 60))
        except (ValueError, TypeError):
            return None
