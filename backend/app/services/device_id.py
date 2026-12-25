"""Accept Windows device IDs with or without the DEV- prefix."""

from __future__ import annotations


def canonical_device_id(value: str | None) -> str:
    raw = (value or "").strip().upper().replace("{", "").replace("}", "")
    if raw.startswith("DEV-"):
        raw = raw[4:]
    return raw.strip()


def stored_device_id(value: str | None) -> str:
    canon = canonical_device_id(value)
    return f"DEV-{canon}" if canon else ""


def device_ids_match(left: str | None, right: str | None) -> bool:
    a = canonical_device_id(left)
    b = canonical_device_id(right)
    return bool(a) and a == b


def device_id_keys(value: str | None) -> list[str]:
    canon = canonical_device_id(value)
    if not canon:
        return []
    return [canon, f"DEV-{canon}"]
