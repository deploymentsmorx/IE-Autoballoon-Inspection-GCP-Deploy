"""Match full Windows DNS host names with older 15-character NetBIOS names."""

from __future__ import annotations


def hostnames_match(stored: str | None, incoming: str | None) -> bool:
    left = (stored or "").strip().lower()
    right = (incoming or "").strip().lower()
    if not left or not right:
        return False
    if left == right:
        return True
    short, long_name = (left, right) if len(left) <= len(right) else (right, left)
    return long_name.startswith(short)


def fuller_hostname(stored: str | None, incoming: str | None) -> str:
    left = (stored or "").strip()
    right = (incoming or "").strip()
    if not left:
        return right
    if not right:
        return left
    if hostnames_match(left, right) and len(right) > len(left):
        return right
    return left
