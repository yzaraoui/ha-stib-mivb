"""Serve the bundled Lovelace card and register it as a dashboard resource."""
from __future__ import annotations

import logging
from pathlib import Path

from homeassistant.core import HomeAssistant

_LOGGER = logging.getLogger(__name__)

# URL the card is served under: /stib_mivb/stib-mivb-card.js
CARD_URL_PATH = "/stib_mivb"
CARD_FILENAME = "stib-mivb-card.js"
CARD_URL = f"{CARD_URL_PATH}/{CARD_FILENAME}"

WWW_DIR = Path(__file__).parent / "www"

# Set once per Home Assistant run so config-entry reloads do not register
# the same static path again.
_STATIC_PATH_REGISTERED_KEY = "stib_mivb_static_path_registered"


async def async_register_card(hass: HomeAssistant) -> None:
    """Serve the bundled card and make it available as a Lovelace resource.

    Failures are logged and never block the integration from setting up: the
    sensors keep working even if the card cannot be served or registered.
    """
    await _async_register_static_path(hass)
    await _async_register_resource(hass)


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


async def _async_register_resource(hass: HomeAssistant) -> None:
    """Add the card to the Lovelace resources if it is not there yet."""
    # Imported here so the integration can start when Lovelace is not set up.
    from homeassistant.components.lovelace.const import LOVELACE_DATA

    lovelace = hass.data.get(LOVELACE_DATA)
    if lovelace is None:
        _LOGGER.debug(
            "Lovelace is not loaded; add %s as a dashboard resource by hand",
            CARD_URL,
        )
        return

    resources = lovelace.resources
    if not hasattr(resources, "async_create_item"):
        # resource_mode: yaml — resources live in configuration.yaml
        _LOGGER.debug(
            "Lovelace resources are defined in YAML; add %s there", CARD_URL
        )
        return

    try:
        if not resources.loaded:
            await resources.async_load()
            resources.loaded = True

        for item in resources.async_items():
            url = str(item.get("url", ""))
            if url.split("?")[0] == CARD_URL:
                return
            # A card copied by hand to /config/www (old install instructions):
            # point the existing resource at the bundled file instead of adding
            # a second one.
            if url.split("?")[0].rsplit("/", 1)[-1] == CARD_FILENAME:
                item_id = item.get("id")
                if item_id:
                    await resources.async_update_item(
                        item_id, {"res_type": "module", "url": CARD_URL}
                    )
                    _LOGGER.info("Updated Lovelace resource %s to %s", url, CARD_URL)
                    return

        await resources.async_create_item({"res_type": "module", "url": CARD_URL})
        _LOGGER.info("Registered Lovelace resource %s", CARD_URL)
    except Exception:  # noqa: BLE001
        _LOGGER.exception("Could not register %s as a Lovelace resource", CARD_URL)
