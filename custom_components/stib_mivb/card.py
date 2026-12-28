"""Serve the bundled Lovelace card and register it as a dashboard resource."""
from __future__ import annotations

import logging
from pathlib import Path

from homeassistant.core import HomeAssistant

_LOGGER = logging.getLogger(__name__)

# The card is served under /stib_mivb/stib-mivb-card.js. The dashboard resource
# URL carries ?v=<integration version> so the browser (and Home Assistant's
# service worker) fetch the new file after an update instead of a cached copy.
CARD_URL_PATH = "/stib_mivb"
CARD_FILENAME = "stib-mivb-card.js"
CARD_URL = f"{CARD_URL_PATH}/{CARD_FILENAME}"

WWW_DIR = Path(__file__).parent / "www"

# Set once per Home Assistant run so config-entry reloads do not register
# the same static path again.
_STATIC_PATH_REGISTERED_KEY = "stib_mivb_static_path_registered"


def card_url(version: str | None) -> str:
    """Return the dashboard resource URL with a cache-busting version suffix."""
    return f"{CARD_URL}?v={version}" if version else CARD_URL


def _is_card_url(url: str) -> bool:
    """Return True for any URL that points at this card file (any path or ?v=)."""
    base = url.split("?", 1)[0].rstrip("/")
    return base == CARD_URL or base.rsplit("/", 1)[-1] == CARD_FILENAME


async def async_register_card(hass: HomeAssistant, version: str | None = None) -> None:
    """Serve the bundled card and make it available as a Lovelace resource.

    Failures are logged and never block the integration from setting up: the
    sensors keep working even if the card cannot be served or registered.
    """
    await _async_register_static_path(hass)
    await _async_register_resource(hass, version)


async def _async_register_static_path(hass: HomeAssistant) -> None:
    """Serve custom_components/stib_mivb/www at /stib_mivb (once per run)."""
    if hass.data.get(_STATIC_PATH_REGISTERED_KEY):
        return
    # Imported here so loading the integration does not pull in the HTTP component.
    from homeassistant.components.http import StaticPathConfig

    try:
        await hass.http.async_register_static_paths(
            [StaticPathConfig(CARD_URL_PATH, str(WWW_DIR), False)]
        )
    except Exception:  # noqa: BLE001
        _LOGGER.exception("Could not serve the STIB/MIVB card at %s", CARD_URL)
        return
    hass.data[_STATIC_PATH_REGISTERED_KEY] = True
    _LOGGER.debug("Serving the STIB/MIVB card at %s", CARD_URL)


async def _async_register_resource(hass: HomeAssistant, version: str | None) -> None:
    """Add or update the card in the Lovelace resources (one entry, versioned URL)."""
    # Imported here so the integration can start when Lovelace is not set up.
    from homeassistant.components.lovelace.const import LOVELACE_DATA

    target = card_url(version)
    lovelace = hass.data.get(LOVELACE_DATA)
    if lovelace is None:
        _LOGGER.debug(
            "Lovelace is not loaded; add %s as a dashboard resource by hand", target
        )
        return

    resources = lovelace.resources
    if not hasattr(resources, "async_create_item"):
        # resource_mode: yaml — resources live in configuration.yaml
        _LOGGER.debug("Lovelace resources are defined in YAML; add %s there", target)
        return

    try:
        if not resources.loaded:
            await resources.async_load()
            resources.loaded = True

        # Every resource pointing at this card file: the bundled URL (with any
        # ?v= suffix) or a card copied by hand to /config/www in earlier versions
        # (legacy /local/stib-mivb-card.js).
        matches = [
            item
            for item in resources.async_items()
            if _is_card_url(str(item.get("url", "")))
        ]
        if not matches:
            await resources.async_create_item({"res_type": "module", "url": target})
            _LOGGER.info("Registered Lovelace resource %s", target)
            return

        first = matches[0]
        first_id = first.get("id")
        if first_id and first.get("url") != target:
            await resources.async_update_item(
                first_id, {"res_type": "module", "url": target}
            )
            _LOGGER.info("Updated Lovelace resource %s to %s", first.get("url"), target)

        # Several entries for the same card load it several times: keep one.
        for extra in matches[1:]:
            extra_id = extra.get("id")
            if extra_id:
                await resources.async_delete_item(extra_id)
                _LOGGER.info("Removed duplicate Lovelace resource %s", extra.get("url"))
    except Exception:  # noqa: BLE001
        _LOGGER.exception("Could not register %s as a Lovelace resource", target)
