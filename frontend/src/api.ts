import { isDesktopApp } from "./device";
import { COSTSHEET_ADMIN_PORTAL } from "./constants/branding";
import type { EditableInstrumentRules } from "./constants/instrumentSuggest";

const API_BASE_KEY = "smorx_api_base";
const ENV_API = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") || "";
const LOCAL_API_FALLBACKS = ["http://127.0.0.1:9686", "http://localhost:9686"];
const isLocalApiUrl = (url: string) => /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(url);

function storedApiBase(): string {
  try {
    return (localStorage.getItem(API_BASE_KEY) || "").replace(/\/$/, "");
  } catch {
    return "";
  }
}

/** In Vite dev, prefer same-origin `/api` (proxied to 9686) to avoid CORS / false "unreachable". */
const API_CANDIDATES = Array.from(
  new Set(
    [
      ...(storedApiBase() ? [storedApiBase()] : []),
      ...(import.meta.env.DEV && !storedApiBase() ? [""] : []),
      ENV_API,
      // Packaged cloud EXE must not fall back to localhost — JWT secrets differ → "Invalid token".
      ...(import.meta.env.DEV || !ENV_API || isLocalApiUrl(ENV_API) ? LOCAL_API_FALLBACKS : []),
    ].filter((b) => b !== undefined && b !== null && (b === "" || Boolean(b)))));
let API = API_CANDIDATES[0] || "http://127.0.0.1:9686";

/** Hosted tablet/browser uses this website, and nginx forwards /api to the API. */
function useSameOriginApi(): boolean {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname;
  return Boolean(host) && !/^(localhost|127\.0\.0\.1)$/i.test(host);
}

if (useSameOriginApi()) {
  API = "";
  try {
    localStorage.removeItem(API_BASE_KEY);
  } catch {
    /* ignore */
  }
}

/** Point this client at the Auto Balloon PC (empty = same host / dev proxy). */
export function setApiBaseOverride(url: string) {
  const clean = url.trim().replace(/\/$/, "");
  if (clean) localStorage.setItem(API_BASE_KEY, clean);
  else localStorage.removeItem(API_BASE_KEY);
  API = clean || (import.meta.env.DEV ? "" : LOCAL_API_FALLBACKS[0]);
}

export function getApiBaseOverride(): string {
  return storedApiBase();
}

function authToken(): string {
  return localStorage.getItem("smorx_token") || "";
}

function authHeaders(): HeadersInit {
  const token = authToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/** Samsung / Android WebView ignores a blob saved after await fetch, and a URL with no extension is stored as .bin. */
export function isTabletDownload(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  if (/Android|iPhone|iPad|iPod|Mobile|Tablet|Silk|Kindle|\bwv\b|SM-T|SM-P|Samsung/i.test(ua)) return true;
  const touch = navigator.maxTouchPoints > 1;
  const coarse = window.matchMedia?.("(pointer: coarse)")?.matches ?? false;
  const noHover = window.matchMedia?.("(hover: none)")?.matches ?? false;
  return touch && coarse && noHover;
}

type DownloadBridge = {
  downloadUrl?: (url: string) => void;
  saveFile?: (base64: string, name: string, mime: string) => void;
  savePdf?: (base64: string, name: string) => void;
};

function deviceBridge(): DownloadBridge | null {
  const w = window as Window & {
    AndroidBridge?: DownloadBridge;
    IEDevice?: DownloadBridge;
    Android?: DownloadBridge;
    IEAndroid?: DownloadBridge;
    SmorxDevice?: DownloadBridge;
  };
  return w.AndroidBridge || w.IEDevice || w.Android || w.IEAndroid || w.SmorxDevice || null;
}

function mimeForName(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".xlsx")) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  if (lower.endsWith(".csv")) return "text/csv";
  if (lower.endsWith(".json")) return "application/json";
  return "application/octet-stream";
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const raw = String(reader.result || "");
      resolve(raw.includes(",") ? raw.split(",")[1] : raw);
    };
    reader.onerror = () => reject(reader.error || new Error("Could not read the file"));
    reader.readAsDataURL(blob);
  });
}

/** Hand the file bytes to the APK. Android writes them into My Files → Download. */
export async function saveTabletBytes(url: string, filename: string): Promise<"saved" | "started" | "needs-tap"> {
  const bridge = deviceBridge();
  if (bridge && (typeof bridge.saveFile === "function" || typeof bridge.savePdf === "function")) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Could not build the file (${res.status})`);
    const base64 = await blobToBase64(await res.blob());
    if (typeof bridge.saveFile === "function") bridge.saveFile(base64, filename, mimeForName(filename));
    else bridge.savePdf!(base64, filename);
    return "saved";
  }
  if (bridge && typeof bridge.downloadUrl === "function") {
    bridge.downloadUrl(url);
    return "started";
  }
  return "needs-tap";
}

/** Native tablet app can save immediately. A browser still needs a second tap with no await before it. */
export function deliverTabletUrl(url: string): "started" | "needs-tap" {
  const bridge = deviceBridge();
  if (bridge && typeof bridge.downloadUrl === "function") {
    bridge.downloadUrl(url);
    return "started";
  }
  return "needs-tap";
}

/** Call this from the Save button click itself. Do not await anything first. */
export function openTabletUrl(url: string): void {
  const bridge = deviceBridge();
  if (bridge && typeof bridge.downloadUrl === "function") {
    bridge.downloadUrl(url);
    return;
  }
  window.location.assign(url);
}

function absoluteApi(path: string): string {
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  if (API) return `${API}${path}`;
  return new URL(path, window.location.href).href;
}

/** Preview/download URLs for <img> and window.open (Bearer header not available). */
function withAuthQuery(path: string): string {
  const token = authToken();
  const sep = path.includes("?") ? "&" : "?";
  return token ? `${API}${path}${sep}token=${encodeURIComponent(token)}` : `${API}${path}`;
}

function apiUnreachableMessage(detail?: string) {
  const where = API || "http://127.0.0.1:9686";
  const extra = detail ? ` (${detail})` : "";
  return `Cannot reach API at ${where}${extra}. Start backend first: backend\\start-api.bat (port 9686), keep that window open, then try again.`;
}

/** Wait until the server finishes — no client-side request timeout. */
async function fetchNoTimeout(url: string, init: RequestInit = {}): Promise<Response> {
  return await fetch(url, init);
}

async function fetchApi(path: string, init: RequestInit = {}): Promise<Response> {
  // Always retry the currently-pinned base first. Without this, every call restarted
  // from API_CANDIDATES[0] (the cloud URL), so a single transient blip against the
  // cloud backend would silently redirect that one request to a local backend
  // (e.g. a dev server left running on :9686) while later requests went back to
  // the cloud — splitting one job's requests across two different backends/job stores.
  // Never hop backends once logged in — tokens are signed per-server (JWT secret).
  const tryOrder = useSameOriginApi() || authToken()
    ? [API]
    : [API, ...API_CANDIDATES.filter((b) => b !== API)];
  let lastErr: unknown = null;
  for (const base of tryOrder) {
    try {
      const res = await fetchNoTimeout(`${base}${path}`, init);
      if (base !== API) {
        console.warn(
          `[api] Switched backend from "${API || "(unset)"}" to "${base || "(same-origin)"}" ` +
            `after a request failed to reach the previous one. Jobs created before this point ` +
            `will not exist on the new backend.`);
      }
      API = base || API;
      return res;
    } catch (e) {
      lastErr = e;
    }
  }
  if (lastErr instanceof Error && lastErr.message.includes("Cannot reach API")) {
    throw lastErr;
  }
  throw new Error(apiUnreachableMessage());
}

async function req<T>(path: string, init: RequestInit & { operation?: string } = {}): Promise<T> {
  const { operation: _operation, ...rest } = init;
  const headers = {
    ...(rest.headers || {}),
    ...authHeaders()} as Record<string, string>;
  if (rest.body && !(rest.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }
  let res: Response;
  try {
    res = await fetchApi(path, { ...rest, headers });
  } catch (e) {
    rethrowFetchError(e);
  }
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const j = await res.json();
      detail = j.detail || j.message || JSON.stringify(j);
    } catch {
      /* ignore */
    }
    throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
  }
  if (res.status === 204) return undefined as T;
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) return res.json();
  return res as unknown as T;
}

function rethrowFetchError(e: unknown): never {
  const msg = e instanceof Error ? e.message : String(e || "");
  if (msg.includes("Cannot reach API") || msg.includes("Save cancelled")) {
    throw new Error(msg);
  }
  if (
    e instanceof TypeError ||
    msg.includes("Failed to fetch") ||
    msg.includes("NetworkError") ||
    msg.includes("Load failed") ||
    msg.includes("private-network") ||
    msg.includes("Private Network")
  ) {
    throw new Error(apiUnreachableMessage(msg));
  }
  throw new Error(msg || apiUnreachableMessage());
}

/** Fetch a file as Blob (Bearer + clearer errors). */
async function fetchBlob(
  pathOrUrl: string,
  init: RequestInit = {}): Promise<Blob> {
  const rest = init;
  const headers = {
    ...(rest.headers || {}),
    ...authHeaders()} as Record<string, string>;
  if (rest.body && !(rest.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  let res: Response;
  try {
    if (pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://")) {
      res = await fetchNoTimeout(pathOrUrl, { ...rest, headers });
    } else {
      res = await fetchApi(pathOrUrl, { ...rest, headers });
    }
  } catch (e) {
    rethrowFetchError(e);
  }
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const j = await res.json();
      detail = j.detail || j.message || JSON.stringify(j);
    } catch {
      /* ignore */
    }
    throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
  }
  return res.blob();
}

/**
 * Save a blob to disk.
 * Desktop EXE: write into Windows Downloads via Tauri (WebView <a download> often does nothing).
 * Browser: Save dialog when available, else normal download.
 */
async function saveBlob(blob: Blob, filename: string): Promise<string> {
  if (await isDesktopApp()) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const bytes = Array.from(new Uint8Array(await blob.arrayBuffer()));
      const savedPath = await invoke<string>("save_download", { filename, bytes });
      if (!savedPath) throw new Error("Save returned no path");
      return savedPath;
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e || "");
      throw new Error(msg || "Could not save file to Downloads");
    }
  }

  const w = window as Window & {
    showSaveFilePicker?: (opts: {
      suggestedName?: string;
      types?: { description: string; accept: Record<string, string[]> }[];
    }) => Promise<{ createWritable: () => Promise<{ write: (b: Blob) => Promise<void>; close: () => Promise<void> }> }>;
  };

  if (typeof w.showSaveFilePicker === "function") {
    try {
      const handle = await w.showSaveFilePicker({
        suggestedName: filename,
        types: [
          {
            description: "Download",
            accept: {
              "application/pdf": [".pdf"],
              "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
              "application/octet-stream": [".*"]}},
        ]});
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return filename;
    } catch (e: unknown) {
      if (e && typeof e === "object" && "name" in e && (e as { name: string }).name === "AbortError") {
        throw new Error("Save cancelled");
      }
    }
  }

  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = filename;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
  return filename;
}

export const api = {
  apiBase: API,
  login: (
    username: string,
    password: string,
    device?: { device_id: string; hostname: string },
    tabletId?: string,
  ) =>
    req<{ token: string; user: User }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password, ...device, tablet_id: tabletId || undefined })}),
  checkInTablet: (device_id: string, hostname: string, label = "", model = "", imei = "", serial = "") =>
    req<TabletRecord>("/api/tablets/check-in", {
      method: "POST",
      body: JSON.stringify({ device_id, hostname, label, model, imei, serial }),
    }),
  tabletStatus: (deviceId: string) =>
    req<TabletRecord>(`/api/tablets/status?device_id=${encodeURIComponent(deviceId)}`),
  listTablets: () => req<TabletRecord[]>("/api/admin/tablets"),
  addTablet: (body: { name: string; username: string; password: string; model?: string; serial?: string; imei?: string }) =>
    req<TabletRecord>("/api/admin/tablets", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  approveTablet: (deviceId: string, body: { name: string; username: string; password: string }) =>
    req<TabletRecord>(`/api/admin/tablets/${encodeURIComponent(deviceId)}/approve`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  rejectTablet: (deviceId: string) =>
    req<TabletRecord>(`/api/admin/tablets/${encodeURIComponent(deviceId)}/reject`, { method: "POST" }),
  removeTablet: (deviceId: string) =>
    req<{ ok: boolean }>(`/api/admin/tablets/${encodeURIComponent(deviceId)}`, { method: "DELETE" }),
  reportFormats: () =>
    req<{ id: string; name: string; part_number: string; part_name: string; rows: ReportRow[]; fields: { key: string; label: string }[] }[]>(
      "/api/report-formats",
    ),
  uploadScannedReport: async (file: File, jobId?: string | null, formatId = "") => {
    const fd = new FormData();
    fd.append("file", file);
    if (jobId) fd.append("job_id", jobId);
    if (formatId) fd.append("format_id", formatId);
    return req<{
      job_id: string;
      created: boolean;
      suggestion: ScanSuggestion;
      message: string;
    }>("/api/jobs/scan-report", { method: "POST", body: fd });
  },
  activate: (body: {
    license_key: string;
    username: string;
    password: string;
    device_id: string;
    hostname: string;
    install_password: string;
    product_code?: string;
  }) =>
    req<{
      token: string;
      customer: {
        customer_id: string;
        organization: string;
        license_key: string;
        status: string;
        product_code?: string;
      };
      installation: {
        installation_id: string;
        device_id: string;
        hostname: string;
        status: string;
        activated_at: string;
      };
      user: { id: string; username: string; role: string; must_change_password?: boolean };
    }>("/api/auth/activate", {
      method: "POST",
      body: JSON.stringify({ product_code: COSTSHEET_ADMIN_PORTAL ? "costsheet" : "autoballoon", ...body })}),
  deviceStatus: (deviceId: string, productCode = COSTSHEET_ADMIN_PORTAL ? "costsheet" : "autoballoon") =>
    req<{
      activated: boolean;
      license_key?: string;
      customer_id?: string;
      installation_id?: string;
      product_code?: string;
    }>(
      `/api/auth/device-status?device_id=${encodeURIComponent(deviceId)}&product_code=${encodeURIComponent(productCode)}`
    ),
  changePassword: (current_password: string, new_password: string) =>
    req<{ ok: boolean }>("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ current_password, new_password })}),
  forgotPassword: (body: {
    username: string;
    new_password: string;
    license_key?: string;
    install_password?: string;
    device_id?: string;
    hostname?: string;
    product_code?: string;
  }) =>
    req<{ ok: boolean; username?: string }>("/api/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({
        product_code: COSTSHEET_ADMIN_PORTAL ? "costsheet" : "autoballoon",
        ...body,
      }),
    }),
  resetEngineerPassword: (userId: string, new_password: string) =>
    req<{ ok: boolean; username?: string; must_change_password?: boolean }>(
      `/api/admin/engineers/${encodeURIComponent(userId)}/reset-password`,
      { method: "POST", body: JSON.stringify({ new_password }) },
    ),
  me: () => req<User>("/api/auth/me"),
  health: () => req<{ ok: boolean; db?: string; service?: string; db_error?: string }>("/api/health"),
  listCustomers: () => req<Customer[]>("/api/admin/customers"),
  createCustomer: (body: {
    organization: string;
    license_key?: string;
    org_id?: string;
    install_password?: string;
    require_device_approval?: boolean;
    product_code?: string;
  }) =>
    req<Customer>("/api/admin/customers", {
      method: "POST",
      body: JSON.stringify({ product_code: COSTSHEET_ADMIN_PORTAL ? "costsheet" : "autoballoon", ...body }),
    }),
  updateCustomer: (
    customerId: string,
    body: Partial<{
      status: string;
      install_password: string;
      require_device_approval: boolean;
      org_id: string;
      product_code: string;
    }>) =>
    req<Customer>(`/api/admin/customers/${customerId}`, {
      method: "PATCH",
      body: JSON.stringify(body)}),
  deleteCustomer: (customerId: string) =>
    req<{
      ok: boolean;
      deleted_users: number;
      deleted_devices: number;
      deleted_installations: number;
      deleted_organizations: number;
    }>("/api/admin/customers/" + customerId, { method: "DELETE" }),
  listApprovedDevices: (customerId: string) =>
    req<ApprovedDevice[]>(`/api/admin/customers/${customerId}/devices`),
  addApprovedDevice: (customerId: string, device_id: string, hostname: string) =>
    req<ApprovedDevice>(`/api/admin/customers/${customerId}/devices`, {
      method: "POST",
      body: JSON.stringify({ device_id, hostname })}),
  deleteApprovedDevice: (customerId: string, deviceRowId: string) =>
    req<{ ok: boolean }>(`/api/admin/customers/${customerId}/devices/${deviceRowId}`, {
      method: "DELETE"}),
  listInstallations: (customerId?: string) =>
    req<Installation[]>(
      `/api/admin/installations${customerId ? `?customer_id=${encodeURIComponent(customerId)}` : ""}`),
  deleteEngineer: (userId: string) =>
    req<{ ok: boolean }>(`/api/admin/engineers/${userId}`, { method: "DELETE" }),
  listOrgs: () => req<Org[]>("/api/admin/organizations"),
  createOrg: (name: string) =>
    req<Org>("/api/admin/organizations", { method: "POST", body: JSON.stringify({ name }) }),
  listEngineers: () => req<Engineer[]>("/api/admin/engineers"),
  addEngineer: (body: {
    full_name: string;
    email: string;
    org_id: string;
    customer_id?: string;
    password?: string;
  }) =>
    req<{ id: string; username: string; email: string; temp_password?: string }>(
      "/api/admin/engineers",
      { method: "POST", body: JSON.stringify(body) }),
  updateAccess: (body: {
    user_id: string;
    active: boolean;
    read: boolean;
    write: boolean;
    delete: boolean;
  }) => req("/api/admin/access", { method: "PUT", body: JSON.stringify(body) }),
  grantFull: (userId: string) =>
    req(`/api/admin/access/grant-full/${userId}`, { method: "POST" }),
  uploadPdfs: async (files: FileList | File[]) => {
    const fd = new FormData();
    Array.from(files).forEach((f) => fd.append("files", f));
    return req<{
      job_id: string;
      files: { index: number; name: string; page_count?: number }[];
      page_count?: number;
      message?: string;
    }>("/api/jobs/upload", {
      method: "POST",
      body: fd});
  },
  runBalloon: (jobId: string, fileIndex = 0, numberingMode: "continuous" | "per_page" = "continuous") =>
    req<{ count: number; balloons: Balloon[]; pass_log: unknown[]; page_count?: number }>(
      `/api/jobs/${jobId}/balloon?file_index=${fileIndex}&passes=1&use_tiles=true&numbering_mode=${numberingMode}`,
      { method: "POST" }),
  getInstrumentRules: () => req<InstrumentRulesResponse>("/api/settings/instrument-rules"),
  saveInstrumentRules: (rules: EditableInstrumentRules) =>
    req<InstrumentRulesResponse>("/api/settings/instrument-rules", {
      method: "PUT",
      body: JSON.stringify(rules),
    }),
  auditCrosscheck: (jobId: string, fileIndex = 0) =>
    req<{
      before: number;
      added: number;
      count: number;
      missing_count: number;
      missing: MissingDim[];
      balloons: Balloon[] | null;
      pass_log: unknown[];
    }>(`/api/jobs/${jobId}/audit?file_index=${fileIndex}&rounds=2&apply=true`, {
      method: "POST"}),
  addMissingDims: (jobId: string, items: MissingDim[]) =>
    req<{ count: number; balloons: Balloon[]; missing_count: number; missing: MissingDim[] }>(
      `/api/jobs/${jobId}/audit/add-missing`,
      { method: "POST", body: JSON.stringify({ items }) }),
  getJob: (jobId: string, page = 0) => req<Job>(`/api/jobs/${jobId}?page=${page}`),
  getPageGeometry: (jobId: string, page = 0) =>
    req<PageGeometry>(`/api/jobs/${jobId}/page-geometry?page=${page}`),
  saveBalloons: (jobId: string, balloons: Balloon[], opts?: { redrawPdf?: boolean }) =>
    req<{ count: number; balloons: Balloon[]; report_rows?: ReportRow[] }>(
      `/api/jobs/${jobId}/balloons?redraw_pdf=${opts?.redrawPdf !== false}`,
      {
        method: "PUT",
        body: JSON.stringify({ balloons })}),
  createBalloon: async (
    jobId: string,
    data: {
      page: number;
      text: string;
      x: number;
      y: number;
      width?: number;
      height?: number;
      balloon?: number;
    }) =>
    req<{ count: number; balloons: Balloon[]; report_rows?: ReportRow[]; created?: number }>(`/api/jobs/${jobId}/balloons/create`, {
      method: "POST",
      body: (() => {
        const fd = new FormData();
        fd.append("page", String(data.page));
        fd.append("text", data.text);
        fd.append("x", String(data.x));
        fd.append("y", String(data.y));
        fd.append("width", String(data.width ?? 24));
        fd.append("height", String(data.height ?? 14));
        if (data.balloon != null && data.balloon > 0) {
          fd.append("balloon_no", String(data.balloon));
        }
        return fd;
      })()}),
  resequenceBalloons: (jobId: string) =>
    req<{ count: number; balloons: Balloon[]; report_rows?: ReportRow[] }>(
      `/api/jobs/${jobId}/balloons/resequence`,
      { method: "POST" },
    ),
  deleteBalloon: (jobId: string, no: number) =>
    req<{ count: number; balloons: Balloon[]; report_rows?: ReportRow[] }>(`/api/jobs/${jobId}/balloons/${no}`, {
      method: "DELETE"}),
  deleteBalloonsMany: (jobId: string, nos: number[]) =>
    req<{ count: number; balloons: Balloon[]; report_rows?: ReportRow[] }>(
      `/api/jobs/${jobId}/balloons/delete-many`,
      { method: "POST", body: JSON.stringify({ balloon_numbers: nos }) },
    ),
  deletePageBalloons: (jobId: string, page: number) =>
    req<{ count: number; balloons: Balloon[]; report_rows?: ReportRow[] }>(
      `/api/jobs/${jobId}/balloons/delete-page?page=${page}`,
      { method: "POST" },
    ),
  balloonArea: (
    jobId: string,
    body: {
      page: number;
      x: number;
      y: number;
      width: number;
      height: number;
      clear_page?: boolean;
      replace_in_area?: boolean;
    },
  ) =>
    req<{ count: number; added: number; balloons: Balloon[]; report_rows?: ReportRow[] }>(
      `/api/jobs/${jobId}/balloon/area`,
      { method: "POST", body: JSON.stringify(body) },
    ),
  saveReport: (
    jobId: string,
    payload: ReportPayload,
    opts?: { localOnly?: boolean; headersOnly?: boolean },
  ) =>
    req(`/api/jobs/${jobId}/report?local_only=${opts?.localOnly ? "true" : "false"}&headers_only=${opts?.headersOnly ? "true" : "false"}`, {
      method: "PUT",
      body: JSON.stringify(payload)}),
  saveReportRowsChunk: (
    jobId: string,
    body: {
      rows: ReportRow[];
      offset: number;
      replace?: boolean;
      done?: boolean;
      measure_columns?: MeasureCol[];
    },
  ) =>
    req<{ ok: boolean; rows: number; offset: number }>(
      `/api/jobs/${jobId}/report/rows?local_only=true`,
      { method: "PUT", body: JSON.stringify(body) },
    ),
  /** Save large reports in chunks so the UI stays responsive. */
  saveReportChunked: async (
    jobId: string,
    payload: ReportPayload,
    onProgress?: (msg: string) => void,
  ) => {
    const rows = payload.rows || [];
    const headers = { ...payload, rows: [] as ReportRow[] };
    onProgress?.("Saving report header…");
    await api.saveReport(jobId, headers, { localOnly: true, headersOnly: true });
    const chunkSize = 400;
    for (let offset = 0; offset < rows.length; offset += chunkSize) {
      const chunk = rows.slice(offset, offset + chunkSize);
      const done = offset + chunk.length >= rows.length;
      onProgress?.(
        `Saving rows ${offset + 1}–${offset + chunk.length} of ${rows.length}…`,
      );
      await new Promise((r) => setTimeout(r, 0));
      await api.saveReportRowsChunk(jobId, {
        rows: chunk,
        offset,
        replace: offset === 0,
        done,
        measure_columns: done ? payload.measure_columns : undefined,
      });
    }
    if (!rows.length) {
      await api.saveReportRowsChunk(jobId, {
        rows: [],
        offset: 0,
        replace: true,
        done: true,
        measure_columns: payload.measure_columns,
      });
    }
  },
  rebuildReport: (jobId: string) =>
    req<{ count: number; rows: ReportRow[] }>(`/api/jobs/${jobId}/report/rebuild`, {
      method: "POST"}),
  extractTitle: (jobId: string) =>
    req<{
      part_number: string;
      part_name: string;
      revision: string;
      material: string;
      mass: string;
      finish: string;
      serial_number: string;
      report_date: string;
      company_name: string;
      supplier_name: string;
      customer_name: string;
      authorized_signatory: string;
    }>(`/api/jobs/${jobId}/title-extract`, { method: "POST"}),
  previewInputUrl: (jobId: string, page = 0, rev = 0) =>
    `${API}/api/jobs/${jobId}/preview/input?page=${page}&v=${rev}`,
  previewBalloonUrl: (jobId: string, page = 0, rev = 0) =>
    `${API}/api/jobs/${jobId}/preview/balloon?page=${page}&v=${rev}`,
  downloadBallooned: (jobId: string) =>
    withAuthQuery(`/api/jobs/${jobId}/download/ballooned`),
  downloadSourceUrl: (jobId: string) =>
    withAuthQuery(`/api/jobs/${jobId}/download/source`),
  downloadReportPdf: (jobId: string, filter?: ReportDownloadFilter) =>
    withAuthQuery(`/api/jobs/${jobId}/report/pdf${reportDownloadQuery(filter)}`),
  downloadExcel: (jobId: string, filter?: ReportDownloadFilter) =>
    withAuthQuery(`/api/jobs/${jobId}/report/excel${reportDownloadQuery(filter)}`),
  downloadTemplateReport: (
    jobId: string,
    kind: string,
    fmt: "pdf" | "excel",
    filter?: ReportDownloadFilter,
  ) => withAuthQuery(`/api/jobs/${jobId}/report/${kind}/${fmt}${reportDownloadQuery(filter)}`),
  downloadCsv: (jobId: string, filter?: ReportDownloadFilter) =>
    withAuthQuery(`/api/jobs/${jobId}/report/csv${reportDownloadQuery(filter)}`),
  downloadJson: (jobId: string, filter?: ReportDownloadFilter) =>
    withAuthQuery(`/api/jobs/${jobId}/report/json${reportDownloadQuery(filter)}`),
  /**
   * Fast download: save headers only (rows already on server), then GET PDF.
   * Pass rowsDirty=true to upload row edits in chunks first.
   */
  downloadReportPdfFile: async (
    jobId: string,
    payload: ReportPayload,
    suggestedName?: string,
    opts?: {
      rowsDirty?: boolean;
      skipSave?: boolean;
      onProgress?: (msg: string) => void;
      filter?: ReportDownloadFilter;
    },
  ) => {
    const filename = suggestedName || `${jobId}_inspection_report.pdf`;
    const onProgress = opts?.onProgress;
    if (!opts?.skipSave) {
      if (opts?.rowsDirty) {
        await api.saveReportChunked(jobId, payload, onProgress);
      } else {
        onProgress?.("Saving report header…");
        const headersOnly = { ...payload, rows: [] as ReportRow[] };
        await api.saveReport(jobId, headersOnly, { localOnly: true, headersOnly: true });
      }
    }
    onProgress?.(
      `Building PDF (${payload.rows?.length || 0} rows)… window stays responsive — please wait`,
    );
    await new Promise((r) => setTimeout(r, 40));
    if (isTabletDownload()) {
      const file = await api.tabletExport(jobId, "pdf", filename, opts?.filter);
      return { tablet: "needs-tap" as const, url: file.url, filename: file.filename };
    }
    return api.downloadFile(api.downloadReportPdf(jobId, opts?.filter), filename);
  },
  /** One-time link whose path ends in .pdf / .xlsx so the tablet saves the real file. */
  tabletExport: async (
    jobId: string,
    kind: string,
    filename: string,
    filter?: ReportDownloadFilter,
  ) => {
    const area = filter?.area;
    const res = await req<{ path: string; filename: string }>(`/api/jobs/${jobId}/export-link`, {
      method: "POST",
      body: JSON.stringify({
        kind,
        filename,
        page: filter?.page,
        area_page: area?.page,
        area_x: area?.x,
        area_y: area?.y,
        area_w: area?.width,
        area_h: area?.height,
      }),
    });
    return { url: absoluteApi(res.path), filename: res.filename };
  },
  authFetch: fetchBlob,
  /** Download API file to disk (Save dialog on desktop when available). */
  downloadFile: async (url: string, filename: string) => {
    if (await isDesktopApp()) {
      const { invoke } = await import("@tauri-apps/api/core");
      const token = authToken();
      const savedPath = await invoke<string>("download_url", {
        url,
        filename,
        authorization: token ? `Bearer ${token}` : null});
      if (!savedPath) throw new Error("Save returned no path");
      return savedPath;
    }
    const blob = await fetchBlob(url);
    if (!blob || blob.size === 0) {
      throw new Error("Download returned an empty file — run auto ballooning / rebuild report first.");
    }
    return saveBlob(blob, filename);
  }};

export type User = {
  id: string;
  username: string;
  email: string;
  full_name: string;
  role: string;
  permissions: { read?: boolean; write?: boolean; delete?: boolean };
  active: boolean;
  must_change_password?: boolean;
  customer_id?: string | null;
};

export type Customer = {
  customer_id: string;
  organization: string;
  license_key: string;
  status: string;
  org_id?: string | null;
  tenant_id?: string | null;
  product_code?: string;
  require_device_approval: boolean;
  has_install_password: boolean;
  approved_devices: number;
  active_installations: number;
};

export type ApprovedDevice = {
  id: string;
  customer_id: string;
  device_id: string;
  hostname: string;
  status: string;
  activated_at: string;
};

export type Installation = {
  installation_id: string;
  customer_id: string;
  device_id: string;
  hostname: string;
  status: string;
  activated_at: string;
};

export type Org = {
  id: string;
  name: string;
  tenant_id: string;
  engineers: number;
  status: string;
  trial_ends: string;
};

export type Engineer = {
  id: string;
  full_name: string;
  email: string;
  username: string;
  status: string;
  org_id?: string;
  customer_id?: string | null;
  active: boolean;
  permissions: { read?: boolean; write?: boolean; delete?: boolean };
};

export type Balloon = {
  balloon: number;
  page: number;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  category?: string;
  pattern?: string;
  bx?: number | null;
  by?: number | null;
  /** Arrow tip (PDF space). When unset, leader joins dim centre. */
  tx?: number | null;
  ty?: number | null;
  /** Arrowhead size scale (1 = default). */
  arrow_size?: number | null;
};

export type MissingDim = {
  id: number;
  page: number;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  size?: number;
  zone?: string;
  pattern?: string;
  category?: string;
  reason?: string;
};

export type ReportRow = {
  sno: number;
  balloon: number;
  page?: number;
  reference: string;
  nominal: string;
  tol_low: string;
  tol_high: string;
  instrument: string;
  unit: string;
  instr_id: string;
  measured: string[];
  remarks: string;
  instrument_auto?: boolean | null;
};

export type MeasureCol = {
  id: string;
  label: string;
  values: Record<string, string>;
};

export type PageGeometry = {
  rotation: number;
  page_width: number;
  page_height: number;
  mediabox_width: number;
  mediabox_height: number;
  preview_scale: number;
  /** PyMuPDF matrix unrotated → display: [a,b,c,d,e,f] */
  rot: number[];
  /** display → unrotated */
  derot: number[];
};

export type ReportDownloadFilter = {
  page?: number;
  area?: { page: number; x: number; y: number; width: number; height: number };
};

function reportDownloadQuery(filter?: ReportDownloadFilter): string {
  if (!filter) return "";
  const q = new URLSearchParams();
  if (filter.page) q.set("page", String(filter.page));
  if (filter.area) {
    q.set("area_page", String(filter.area.page));
    q.set("area_x", String(filter.area.x));
    q.set("area_y", String(filter.area.y));
    q.set("area_w", String(filter.area.width));
    q.set("area_h", String(filter.area.height));
  }
  const s = q.toString();
  return s ? `?${s}` : "";
}

export function reportFilterSuffix(filter?: ReportDownloadFilter): string {
  if (!filter) return "";
  const parts: string[] = [];
  if (filter.page) parts.push(`_p${filter.page}`);
  if (filter.area) parts.push("_area");
  return parts.join("");
}

export type ReportPayload = {
  part_number: string;
  part_name: string;
  revision: string;
  material: string;
  mass: string;
  finish: string;
  serial_number?: string;
  report_date?: string;
  company_name?: string;
  supplier_name?: string;
  customer_name?: string;
  authorized_signatory?: string;
  rows: ReportRow[];
  measure_columns: MeasureCol[];
  master_fields?: Record<string, string>;
};

export type Job = {
  id: string;
  files: { index: number; name: string; path: string; page_count?: number }[];
  balloons: Balloon[];
  report_rows: ReportRow[];
  measure_columns: MeasureCol[];
  missing_dimensions?: MissingDim[];
  part_number?: string;
  part_name?: string;
  revision?: string;
  material?: string;
  mass?: string;
  finish?: string;
  serial_number?: string;
  report_date?: string;
  company_name?: string;
  supplier_name?: string;
  customer_name?: string;
  authorized_signatory?: string;
  master_fields?: Record<string, string>;
  page_geometry?: PageGeometry;
  balloon_numbering?: "continuous" | "per_page";
  status: string;
  page_count?: number;
  scan_suggestion?: ScanSuggestion | null;
};

export type ScanSuggestion = {
  part_number?: string;
  part_name?: string;
  revision?: string;
  material?: string;
  mass?: string;
  finish?: string;
  serial_number?: string;
  report_date?: string;
  company_name?: string;
  supplier_name?: string;
  customer_name?: string;
  authorized_signatory?: string;
  rows?: ReportRow[];
  master_fields?: Record<string, string>;
  format_name?: string;
  extractor?: string;
  summary?: string;
};

export type TabletRecord = {
  device_id: string;
  hostname: string;
  label?: string;
  model?: string;
  imei?: string;
  serial?: string;
  username?: string;
  status: string;
  first_seen?: string;
  last_seen?: string;
  approved_at?: string;
};

export function measureStatus(
  nominal: string,
  tolLow: string,
  tolHigh: string,
  measured: string): "green" | "yellow" | "red" | "empty" {
  const num = (s: string) => {
    const m = String(s || "").match(/[-+]?\d*\.?\d+/);
    return m ? parseFloat(m[0]) : null;
  };
  const m = num(measured);
  if (m == null) return "empty";
  const n = num(nominal);
  if (n == null) return "empty";
  if (Math.abs(m - n) < 1e-9) return "green";
  let lo = num(tolLow);
  let hi = num(tolHigh);
  if (lo == null && hi == null) return "red";
  if (lo == null && hi != null) {
    lo = -Math.abs(hi);
    hi = Math.abs(hi);
  }
  if (hi == null && lo != null) {
    hi = Math.abs(lo);
    lo = -Math.abs(lo);
  }
  const low = n + (lo ?? 0);
  const high = n + (hi ?? 0);
  const a = Math.min(low, high);
  const b = Math.max(low, high);
  if (m >= a && m <= b) return "yellow";
  return "red";
}

/** Instrument auto-selection rules from the settings API (rules: null = built-in defaults). */
export type InstrumentRulesResponse = {
  rules: EditableInstrumentRules | null;
  updated_by: string;
  updated_at: string;
  can_edit: boolean;
};
