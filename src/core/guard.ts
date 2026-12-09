/**
 * Who may call the local app (RER-90). The app listens on this machine only, but a web page open in
 * the same browser can still send it requests, and a DNS trick can point another name at it.
 * One guard for every request:
 * - the Host must be this machine (localhost, 127.0.0.1 or [::1]);
 * - a request that changes something must come from the app's own pages, and any body must be JSON.
 */
export interface GuardInput {
  method: string;
  host: string | null;
  origin: string | null;
  secFetchSite: string | null;
  contentType: string | null;
}

export type GuardResult = { ok: true } | { ok: false; message: string };

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

function hostName(host: string): string {
  const h = host.trim().toLowerCase();
  if (h.startsWith("[")) return h.slice(0, h.indexOf("]") + 1);
  return h.split(":")[0];
}

export function guardRequest(r: GuardInput): GuardResult {
  if (!r.host || !LOCAL.has(hostName(r.host))) {
    return { ok: false, message: "Rerunix answers only on this machine (localhost)." };
  }
  const method = r.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return { ok: true };

  if (r.origin) {
    let originHost = "";
    try {
      originHost = new URL(r.origin).host.toLowerCase();
    } catch {
      /* "null" and other odd origins are not the app's own pages. */
    }
    if (originHost !== r.host.trim().toLowerCase()) return { ok: false, message: "This request did not come from the Rerunix app." };
  } else if (r.secFetchSite && r.secFetchSite !== "same-origin" && r.secFetchSite !== "none") {
    return { ok: false, message: "This request did not come from the Rerunix app." };
  }
  if (r.contentType && !/^application\/json\b/i.test(r.contentType.trim())) {
    return { ok: false, message: "Send JSON (content-type: application/json)." };
  }
  return { ok: true };
}
