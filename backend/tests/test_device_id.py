from __future__ import annotations

import unittest

from app.services.device_id import (
    canonical_device_id,
    device_id_keys,
    device_ids_match,
    stored_device_id,
)


class DeviceIdTests(unittest.TestCase):
    def test_prefix_is_optional(self):
        raw = "1972A379-DBBF-4D8F-8551-E434DF9D86EB"
        self.assertEqual(canonical_device_id(raw), raw)
        self.assertEqual(stored_device_id(raw), f"DEV-{raw}")
        self.assertEqual(stored_device_id(f"DEV-{raw}"), f"DEV-{raw}")
        self.assertTrue(device_ids_match(raw, f"DEV-{raw}"))
        self.assertTrue(device_ids_match(f"{{{raw}}}", raw.lower()))
        self.assertEqual(device_id_keys(raw), [raw, f"DEV-{raw}"])
        self.assertFalse(device_ids_match(raw, "OTHER-DEVICE"))


if __name__ == "__main__":
    unittest.main()
