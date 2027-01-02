const DEFAULT_API_BASE_URL = "https://price-tracker-api-wist.onrender.com";
const MAX_WAKE_ATTEMPTS = 5;
const WAKE_RETRY_DELAY_MS = 15_000;

/** Delays execution during Render cold-start polling without busy-waiting. */
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Compares two secrets in constant time using SHA-256 digests. */
async function secretsMatch(expected, provided) {
  if (!expected || !provided) return false;
  const encoder = new TextEncoder();
  const [expectedHash, providedHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
    crypto.subtle.digest("SHA-256", encoder.encode(provided)),
  ]);
  return crypto.subtle.timingSafeEqual(expectedHash, providedHash);
}

/** Wakes a sleeping Render free-tier backend via GET /api/health before checking prices. */
async function wakeBackend(baseUrl) {
  let lastStatus = 0;
  for (let attempt = 1; attempt <= MAX_WAKE_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(`${baseUrl}/api/health`, {
        method: "GET",
        signal: AbortSignal.timeout(45_000),
      });
      lastStatus = response.status;
      if (response.ok) {
        return { woke: true, attempts: attempt, status: lastStatus };
      }
    } catch (error) {
      console.warn(JSON.stringify({ event: "health_retry", attempt, error: String(error) }));
    }
    if (attempt < MAX_WAKE_ATTEMPTS) {
      await sleep(WAKE_RETRY_DELAY_MS);
    }
  }
  return { woke: false, attempts: MAX_WAKE_ATTEMPTS, status: lastStatus };
}

/** Triggers POST /api/checker/run and returns the HTTP status and summary payload. */
async function runPriceChecker(baseUrl, cronSecret) {
  const wake = await wakeBackend(baseUrl);
  if (!wake.woke) {
    throw new Error(`Render backend failed health check after ${wake.attempts} attempts (status ${wake.status})`);
  }

  const headers = {};
  if (cronSecret) {
    headers["x-cron-secret"] = cronSecret;
  }

  const response = await fetch(`${baseUrl}/api/checker/run`, {
    method: "POST",
    headers,
    signal: AbortSignal.timeout(120_000),
  });
  const body = await response.text();
  if (!response.ok) {
    throw new Error(`Checker trigger returned HTTP ${response.status}: ${body}`);
  }
  return { wake, status: response.status, body };
}

export default {
  /** Handles manual status checks and secret-authenticated on-demand triggers. */
  async fetch(request, env) {
    const baseUrl = (env.API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/+$/, "");
    const url = new URL(request.url);

    if (request.method === "POST" && url.pathname === "/run") {
      const authorized = await secretsMatch(env.CRON_SECRET, request.headers.get("x-cron-secret"));
      if (!authorized) {
        return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
      }
      const result = await runPriceChecker(baseUrl, env.CRON_SECRET);
      return Response.json({ ok: true, ...result });
    }

    return Response.json({
      service: "sahidaam-cron",
      schedule: "30 3,15 * * *",
      target: `${baseUrl}/api/checker/run`,
      secretConfigured: Boolean(env.CRON_SECRET),
    });
  },

  /** Runs twice daily on Cloudflare Cron Triggers (03:30 UTC and 15:30 UTC). */
  async scheduled(controller, env, ctx) {
    const baseUrl = (env.API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/+$/, "");
    if (!env.CRON_SECRET) {
      throw new Error("CRON_SECRET Worker secret is not configured");
    }

    const task = runPriceChecker(baseUrl, env.CRON_SECRET).then((result) => {
      console.log(JSON.stringify({ event: "cron_completed", cron: controller.cron, ...result }));
    });
    ctx.waitUntil(task);
  },
};
