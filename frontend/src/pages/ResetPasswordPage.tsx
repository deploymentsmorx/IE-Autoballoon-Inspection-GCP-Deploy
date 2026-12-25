import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { getDeviceInfo, isDesktopApp, isTabletClient } from "../device";
import { APP_TITLE } from "../constants/branding";

export default function ResetPasswordPage() {
  const nav = useNavigate();
  const [username, setUsername] = useState("");
  const [licenseKey, setLicenseKey] = useState(localStorage.getItem("smorx_license_key") || "");
  const [installPassword, setInstallPassword] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [deviceId, setDeviceId] = useState("");
  const [hostname, setHostname] = useState("");
  const [desktop, setDesktop] = useState(false);
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    isDesktopApp().then((v) => {
      setDesktop(v);
      if (v) {
        getDeviceInfo().then((info) => {
          setDeviceId(info.device_id);
          setHostname(info.hostname);
        });
      }
    });
  }, []);

  if (isTabletClient()) {
    return (
      <div className="page-center">
        <div className="card">
          <h1>Reset password</h1>
          <p className="muted">
            Tablet passwords are reset by Super Admin. Ask Super Admin to set a new password, then sign in.
          </p>
          <Link className="btn btn-primary" to="/login">
            Back to sign in
          </Link>
        </div>
      </div>
    );
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (next.length < 8) {
      setErr("New password must be at least 8 characters");
      return;
    }
    if (next !== confirm) {
      setErr("New passwords do not match");
      return;
    }
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      await api.forgotPassword({
        username: username.trim(),
        new_password: next,
        license_key: licenseKey.trim(),
        install_password: desktop ? "" : installPassword,
        ...(desktop && deviceId
          ? { device_id: deviceId.trim().toUpperCase(), hostname: hostname.trim() }
          : {}),
      });
      setMsg("Password updated. Sign in with the new password.");
      window.setTimeout(() => nav("/login", { replace: true }), 900);
    } catch (ex: unknown) {
      setErr(ex instanceof Error ? ex.message : "Could not reset password");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-center">
      <div className="card">
        <div className="logo-box">
          <img src="/smorx-logo-full.png" alt="SmorX.ai" />
        </div>
        <h1>Reset password</h1>
        <p className="muted">
          {desktop
            ? "Enter the email for this activated PC, then set a new password."
            : "Enter the account, license, and install password, then set a new password. Super Admin can also reset it."}
        </p>
        <p className="muted" style={{ fontSize: "0.85rem" }}>
          {APP_TITLE}
        </p>
        <form onSubmit={onSubmit}>
          <div className="field">
            <label>Email</label>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
            />
          </div>
          {!desktop && (
            <>
              <div className="field">
                <label>License key</label>
                <input
                  value={licenseKey}
                  onChange={(e) => setLicenseKey(e.target.value)}
                  placeholder="AB-2026-001"
                  autoComplete="off"
                  required
                />
              </div>
              <div className="field">
                <label>Install password</label>
                <input
                  type={show ? "text" : "password"}
                  value={installPassword}
                  onChange={(e) => setInstallPassword(e.target.value)}
                  placeholder="Provided by SmorX admin"
                  autoComplete="off"
                  required
                />
              </div>
            </>
          )}
          {desktop && (
            <>
              <div className="field">
                <label>Device ID (this PC)</label>
                <input value={deviceId || "Detecting…"} readOnly disabled title={deviceId} />
              </div>
              <div className="field">
                <label>Host name (this PC)</label>
                <input value={hostname || "Detecting…"} readOnly disabled title={hostname} />
              </div>
            </>
          )}
          <div className="field">
            <label>New password</label>
            <input
              type={show ? "text" : "password"}
              value={next}
              onChange={(e) => setNext(e.target.value)}
              minLength={8}
              required
            />
          </div>
          <div className="field">
            <label>Confirm new password</label>
            <div className="password-wrap">
              <input
                type={show ? "text" : "password"}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                minLength={8}
                required
              />
              <button type="button" className="show" onClick={() => setShow((s) => !s)}>
                {show ? "Hide" : "Show"}
              </button>
            </div>
          </div>
          {err && <div className="error">{err}</div>}
          {msg && <div className="ok">{msg}</div>}
          <button className="btn btn-primary" disabled={busy || (desktop && (!deviceId || !hostname))}>
            {busy ? "Saving…" : "Reset password"}
          </button>
        </form>
        <p className="muted mt" style={{ fontSize: "0.8rem" }}>
          Remembered it?{" "}
          <Link to="/login" style={{ color: "var(--blue)" }}>
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
