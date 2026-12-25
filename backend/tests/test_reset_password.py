from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from fastapi import HTTPException

from app.core import database as dbmod
from app.core.security import hash_password, verify_password
from app.services import auth_service, customer_service, license_json, license_service, local_store
from app.services.device_id import device_ids_match, stored_device_id
from app.services.hostname import hostnames_match


class ResetPasswordTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp.name) / "smorx.json"
        self.original_path = local_store.DB_PATH
        self.original_pg = dbmod.USE_POSTGRES
        self.original_session = dbmod.SessionLocal
        local_store.DB_PATH = self.db_path
        dbmod.USE_POSTGRES = False
        dbmod.SessionLocal = None
        local_store.ensure_seed(hash_password)
        db = local_store.load()
        db["organizations"].append(
            {"id": "org-1", "name": "Smorx", "tenant_id": "ORG-1", "status": "Active"}
        )
        local_store.save(db)
        self.customer = customer_service.create_customer(
            organization="Smorx",
            license_key="AB-RESET-1",
            org_id="org-1",
            install_password="install123",
            require_device_approval=True,
            product_code="autoballoon",
        )
        created = auth_service.add_engineer(
            "Pat Engineer",
            "pat@smorx.ai",
            "org-1",
            "oldpass12",
            self.customer["customer_id"],
        )
        auth_service.grant_full(created["id"])
        self.user_id = created["id"]
        license_json.add_approved_device(
            self.customer["customer_id"],
            "DEV-RESET-1",
            "DESKTOP-RESET",
        )
        db = local_store.load()
        db["installations"].append(
            {
                "installation_id": "INST-RESET",
                "customer_id": self.customer["customer_id"],
                "device_id": "DEV-RESET-1",
                "hostname": "DESKTOP-RESET",
                "status": "Active",
            }
        )
        local_store.save(db)

    def tearDown(self):
        local_store.DB_PATH = self.original_path
        dbmod.USE_POSTGRES = self.original_pg
        dbmod.SessionLocal = self.original_session
        self.tmp.cleanup()

    def test_full_hostname_matches_old_truncated_name(self):
        self.assertTrue(hostnames_match("DESKTOP-RESET", "DESKTOP-RESET-LONG"))
        self.assertFalse(hostnames_match("DESKTOP-RESET", "OTHER-PC"))

    def test_device_id_matches_without_dev_prefix(self):
        self.assertTrue(device_ids_match("DEV-RESET-1", "RESET-1"))
        self.assertEqual(stored_device_id("RESET-1"), "DEV-RESET-1")
        license_service.verify_device_for_login(
            self.customer["customer_id"],
            "RESET-1",
            "DESKTOP-RESET",
        )

    def test_admin_reset_sets_temporary_password(self):
        result = auth_service.admin_reset_password(self.user_id, "temppass")
        self.assertTrue(result["ok"])
        self.assertTrue(result["must_change_password"])
        user = auth_service.get_user(self.user_id)
        self.assertTrue(verify_password("temppass", user["password_hash"]))
        self.assertTrue(user["must_change_password"])

    def test_forgot_password_requires_license_and_device(self):
        user = auth_service.find_user_by_login("pat@smorx.ai")
        license_service.verify_forgot_password(
            user=user,
            license_key="AB-RESET-1",
            install_password="install123",
            product_code="autoballoon",
            device_id="DEV-RESET-1",
            hostname="DESKTOP-RESET",
        )
        auth_service.set_password(user["id"], "newpass12", must_change=False)
        updated = auth_service.get_user(self.user_id)
        self.assertTrue(verify_password("newpass12", updated["password_hash"]))
        self.assertFalse(updated["must_change_password"])

        license_service.verify_forgot_password(
            user=user,
            license_key="",
            install_password="",
            product_code="autoballoon",
            device_id="DEV-RESET-1",
            hostname="DESKTOP-RESET",
        )

        with self.assertRaises(HTTPException):
            license_service.verify_forgot_password(
                user=user,
                license_key="WRONG",
                install_password="install123",
                product_code="autoballoon",
                device_id="DEV-RESET-1",
                hostname="DESKTOP-RESET",
            )

        with self.assertRaises(HTTPException):
            license_service.verify_forgot_password(
                user=user,
                license_key="AB-RESET-1",
                install_password="",
                product_code="autoballoon",
            )


if __name__ == "__main__":
    unittest.main()
