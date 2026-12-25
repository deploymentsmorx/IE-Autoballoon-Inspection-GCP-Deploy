"""License activation + device binding."""

from __future__ import annotations

import secrets
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import select

from app.core import database as dbmod
from app.core.config import settings
from app.core.security import create_token, verify_password
from app.models import ApprovedDevice, Customer, Installation, User
from app.services import auth_service, license_json
from app.services.customer_service import _normalize_product
from app.services.device_id import device_id_keys, device_ids_match, stored_device_id
from app.services.hostname import fuller_hostname, hostnames_match


def _pg() -> bool:
    try:
        ok = dbmod.ensure_postgres()
        if ok and dbmod.SessionLocal is not None:
            return True
    except HTTPException:
        raise
    except Exception:
        if not settings.json_store_allowed:
            raise HTTPException(
                status_code=503,
                detail="Cannot reach AWS PostgreSQL. Licenses were not saved to a local file.",
            )
        return False
    if not settings.json_store_allowed:
        raise HTTPException(
            status_code=503,
            detail="Cannot reach AWS PostgreSQL. Licenses were not saved to a local file.",
        )
    return False


def device_status(device_id: str, product_code: str = "autoballoon") -> dict:
    """
    Server-side truth for "is this machine already activated?", keyed by the
    Windows MachineGuid (stable across app reinstalls/updates, unlike the
    browser localStorage flag the desktop app otherwise relies on).
    """
    if not _pg():
        return license_json.device_status(device_id, product_code)

    device_id = stored_device_id(device_id)
    if not device_id:
        return {"activated": False}

    try:
        product_code = _normalize_product(product_code)
    except HTTPException:
        return {"activated": False}

    with dbmod.SessionLocal() as db:
        inst = db.scalar(
            select(Installation).where(
                Installation.device_id.in_(device_id_keys(device_id)),
                Installation.status == "Active",
            )
        )
        if inst is None:
            return {"activated": False}
        customer = db.get(Customer, inst.customer_id)
        if customer is None or customer.status != "Active":
            return {"activated": False}
        cust_product = getattr(customer, "product_code", None) or "autoballoon"
        if cust_product != product_code:
            return {"activated": False}
        if customer.require_device_approval:
            approved = db.scalar(
                select(ApprovedDevice).where(
                    ApprovedDevice.customer_id == customer.customer_id,
                    ApprovedDevice.device_id.in_(device_id_keys(device_id)),
                )
            )
            if approved is None or approved.status != "Active":
                return {"activated": False}
            if not hostnames_match(inst.hostname, approved.hostname):
                return {"activated": False}
        return {
            "activated": True,
            "license_key": customer.license_key,
            "customer_id": customer.customer_id,
            "installation_id": inst.installation_id,
            "product_code": cust_product,
        }


def verify_device_for_login(customer_id: str, device_id: str, hostname: str) -> None:
    """
    Enforce that a desktop login comes from the same device_id + hostname
    recorded when this customer's license was activated. Raises 403 on any
    mismatch or missing/inactive installation.
    """
    if not _pg():
        license_json.verify_device_for_login(customer_id, device_id, hostname)
        return

    device_id = stored_device_id(device_id)
    hostname = hostname.strip()

    with dbmod.SessionLocal() as db:
        inst = db.scalar(
            select(Installation).where(
                Installation.customer_id == customer_id,
                Installation.status == "Active",
            )
        )
        if inst is None:
            raise HTTPException(
                status_code=403,
                detail="No active installation registered for this account — activate on this device first",
            )
        if not device_ids_match(inst.device_id, device_id) or not hostnames_match(inst.hostname, hostname):
            raise HTTPException(
                status_code=403,
                detail="This device does not match the registered installation for this account",
            )
        updated = fuller_hostname(inst.hostname, hostname)
        if updated and updated != (inst.hostname or ""):
            inst.hostname = updated
            db.commit()


def verify_forgot_password(
    *,
    user: dict,
    license_key: str,
    install_password: str,
    product_code: str = "autoballoon",
    device_id: str | None = None,
    hostname: str | None = None,
) -> None:
    """Confirm a forgotten-password reset with license + install password, and device on EXE."""
    product_code = _normalize_product(product_code)
    license_key = (license_key or "").strip()
    desktop_reset = bool((device_id or "").strip())
    if not license_key and not desktop_reset:
        raise HTTPException(status_code=400, detail="License key is required")
    if desktop_reset and not (hostname or "").strip():
        raise HTTPException(status_code=400, detail="Host name is required to reset password on this PC")
    if user.get("role") == "super_admin":
        raise HTTPException(
            status_code=403,
            detail="Super Admin password is changed after sign-in, or reset from the server.",
        )
    if str(user.get("email") or "").lower().endswith("@tablet.local"):
        raise HTTPException(
            status_code=403,
            detail="Tablet passwords are reset by Super Admin.",
        )
    if not user.get("active"):
        raise HTTPException(status_code=403, detail="Account inactive — ask super admin")

    customer_id = user.get("customer_id")
    if not customer_id:
        raise HTTPException(status_code=403, detail="Account is not linked to a customer license")

    if not _pg():
        db = license_json.local_store.load()
        customer = next((c for c in db.get("customers", []) if c.get("customer_id") == customer_id), None)
        if customer is None or customer.get("status") != "Active":
            raise HTTPException(status_code=403, detail="Customer license is inactive")
        stored_key = (customer.get("license_key") or "").strip()
        if license_key and stored_key != license_key:
            raise HTTPException(status_code=403, detail="License key does not match this account")
        if not license_key and not desktop_reset:
            raise HTTPException(status_code=400, detail="License key is required")
        cust_product = customer.get("product_code") or "autoballoon"
        if cust_product != product_code:
            raise HTTPException(status_code=403, detail="This license is not for this product")
        hashed = customer.get("install_password_hash")
        if hashed and not desktop_reset and (not install_password or not verify_password(install_password, hashed)):
            raise HTTPException(status_code=403, detail="Invalid install password")
        if device_id:
            license_json.verify_device_for_login(customer_id, device_id, hostname or "")
        return

    with dbmod.SessionLocal() as db:
        customer = db.get(Customer, customer_id)
        if customer is None or customer.status != "Active":
            raise HTTPException(status_code=403, detail="Customer license is inactive")
        stored_key = (customer.license_key or "").strip()
        if license_key and stored_key != license_key:
            raise HTTPException(status_code=403, detail="License key does not match this account")
        if not license_key and not desktop_reset:
            raise HTTPException(status_code=400, detail="License key is required")
        cust_product = getattr(customer, "product_code", None) or "autoballoon"
        if cust_product != product_code:
            raise HTTPException(status_code=403, detail="This license is not for this product")
        if customer.install_password_hash and not desktop_reset:
            if not install_password or not verify_password(install_password, customer.install_password_hash):
                raise HTTPException(status_code=403, detail="Invalid install password")
    if device_id:
        verify_device_for_login(customer_id, device_id, hostname or "")


def verify_user_product(user: dict, product_code: str, required_permission: str = "read") -> dict:
    """Confirm an active engineer license or this app's super-admin access."""
    product_code = _normalize_product(product_code)
    if user.get("role") == "super_admin":
        admin_product = "costsheet" if settings.costsheet_admin_portal_only else "autoballoon"
        if product_code != admin_product:
            raise HTTPException(status_code=403, detail="Super admin access is not enabled for this product")
        return {
            "customer_id": None,
            "organization": "Cost Sheet" if admin_product == "costsheet" else "Inspection",
            "product_code": product_code,
            "super_admin": True,
        }
    if not user.get("active") or not (user.get("permissions") or {}).get(required_permission):
        raise HTTPException(status_code=403, detail="Account access is not active")
    customer_id = user.get("customer_id")
    if not customer_id:
        raise HTTPException(status_code=403, detail="Account is not linked to a customer license")
    if not _pg():
        return license_json.verify_user_product(user, product_code, required_permission)
    with dbmod.SessionLocal() as db:
        customer = db.get(Customer, customer_id)
        if customer is None or customer.status != "Active":
            raise HTTPException(status_code=403, detail="Customer license is inactive")
        customer_product = getattr(customer, "product_code", None) or "autoballoon"
        if customer_product != product_code:
            raise HTTPException(status_code=403, detail="Account is not provisioned for Cost Sheet")
        return {
            "customer_id": customer.customer_id,
            "organization": customer.organization,
            "product_code": customer_product,
        }


def activate_installation(
    *,
    license_key: str,
    username: str,
    password: str,
    device_id: str,
    hostname: str = "",
    install_password: str = "",
    product_code: str = "autoballoon",
) -> dict:
    """
    First-launch EXE flow:
      install password + license + user + admin-provided device_id/hostname → bind → JWT
    """
    if not _pg():
        return license_json.activate_installation(
            license_key=license_key,
            username=username,
            password=password,
            device_id=device_id,
            hostname=hostname,
            install_password=install_password,
            product_code=product_code,
        )

    product_code = _normalize_product(product_code)
    license_key = license_key.strip()
    device_id = stored_device_id(device_id)
    hostname = hostname.strip()
    if not license_key or not device_id or not hostname:
        raise HTTPException(
            status_code=400,
            detail="license_key, device_id, and hostname are required",
        )

    user = auth_service.find_user_by_login(username)
    if not user or not verify_password(password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid username or password")
    if not user.get("active") and user.get("role") != "super_admin":
        raise HTTPException(status_code=403, detail="Account inactive")

    with dbmod.SessionLocal() as db:
        customer = db.scalar(select(Customer).where(Customer.license_key == license_key))
        if customer is None or customer.status != "Active":
            raise HTTPException(status_code=403, detail="Invalid or inactive license")

        cust_product = getattr(customer, "product_code", None) or "autoballoon"
        if cust_product != product_code:
            raise HTTPException(
                status_code=403,
                detail=f"This license is for '{cust_product}', not '{product_code}'",
            )

        if product_code == "costsheet":
            if user.get("role") == "super_admin":
                raise HTTPException(
                    status_code=403,
                    detail="Super Admin accounts sign in through the Cost Sheet web app, not a customer EXE license.",
                )
            if user.get("customer_id") != customer.customer_id:
                raise HTTPException(
                    status_code=403,
                    detail="This sign-in account is not linked to the license provided.",
                )

        if product_code == "costsheet" and not customer.install_password_hash:
            raise HTTPException(
                status_code=403,
                detail="No install password is configured for this license. Contact the administrator.",
            )
        if customer.install_password_hash:
            if not install_password or not verify_password(install_password, customer.install_password_hash):
                raise HTTPException(status_code=403, detail="Invalid install password")

        if customer.require_device_approval:
            approved = db.scalar(
                select(ApprovedDevice).where(
                    ApprovedDevice.customer_id == customer.customer_id,
                    ApprovedDevice.device_id.in_(device_id_keys(device_id)),
                )
            )
            if approved is None:
                raise HTTPException(
                    status_code=403,
                    detail="Device not approved — contact SmorX admin",
                )
            if not hostnames_match(approved.hostname, hostname):
                raise HTTPException(status_code=403, detail="Hostname does not match admin record")
            if approved.status == "Revoked":
                raise HTTPException(status_code=403, detail="Device approval revoked")

        other = db.scalar(
            select(Installation).where(
                Installation.customer_id == customer.customer_id,
                Installation.status == "Active",
                Installation.device_id.notin_(device_id_keys(device_id)),
            )
        )
        if other is not None:
            raise HTTPException(
                status_code=403,
                detail="License already registered to another device",
            )

        inst = db.scalar(
            select(Installation).where(
                Installation.customer_id == customer.customer_id,
                Installation.device_id.in_(device_id_keys(device_id)),
            )
        )
        now = datetime.now(timezone.utc)
        if inst is None:
            inst = Installation(
                installation_id=f"INST-{secrets.token_hex(4).upper()}",
                customer_id=customer.customer_id,
                device_id=device_id,
                hostname=hostname,
                status="Active",
                activated_at=now,
                last_seen_at=now,
            )
            db.add(inst)
        else:
            if inst.status != "Active":
                raise HTTPException(status_code=403, detail="Installation blocked")
            inst.hostname = hostname
            inst.last_seen_at = now
            if inst.activated_at is None:
                inst.activated_at = now

        if customer.require_device_approval:
            approved = db.scalar(
                select(ApprovedDevice).where(
                    ApprovedDevice.customer_id == customer.customer_id,
                    ApprovedDevice.device_id.in_(device_id_keys(device_id)),
                )
            )
            if approved is not None:
                approved.status = "Active"
                approved.activated_at = now
                approved.hostname = fuller_hostname(approved.hostname, hostname)

        db_user = db.get(User, user["id"])
        if db_user is not None:
            if not db_user.customer_id:
                db_user.customer_id = customer.customer_id

        db.commit()
        db.refresh(inst)
        token = create_token(user)
        return {
            "token": token,
            "customer": {
                "customer_id": customer.customer_id,
                "organization": customer.organization,
                "license_key": customer.license_key,
                "status": customer.status,
                "product_code": cust_product,
            },
            "installation": {
                "installation_id": inst.installation_id,
                "device_id": inst.device_id,
                "hostname": inst.hostname or "",
                "status": inst.status,
                "activated_at": inst.activated_at.isoformat() if inst.activated_at else "",
            },
            "user": {
                "id": user["id"],
                "username": user["username"],
                "role": user["role"],
                "must_change_password": bool(user.get("must_change_password")),
            },
        }
