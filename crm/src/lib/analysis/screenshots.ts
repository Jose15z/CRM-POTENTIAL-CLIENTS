import { putFile } from "@/lib/storage";
import { isPrivateHost } from "./site-audit";

export type Shot = { label: string; url: string };

export function screenshotsAvailable(): boolean {
  return !process.env.VERCEL && process.env.DISABLE_SCREENSHOTS !== "1";
}

/**
 * Desktop + mobile captures with Playwright. Runs locally / in the worker
 * (Vercel functions can't run a browser). `allowLocal` is only for our own demos.
 */
export async function captureScreenshots(url: string, keyPrefix: string, opts: { allowLocal?: boolean; fullPage?: boolean } = {}): Promise<Shot[]> {
  if (!screenshotsAvailable()) throw new Error("Las capturas se generan en local o en el worker (npm run worker), no en Vercel.");
  const u = new URL(url);
  if (!opts.allowLocal && isPrivateHost(u.hostname)) throw new Error("Host privado no permitido");
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined }).catch(() => chromium.launch({ channel: "chrome" }));
  const shots: Shot[] = [];
  try {
    for (const [label, viewport, isMobile] of [
      ["escritorio", { width: 1440, height: 900 }, false],
      ["movil", { width: 390, height: 844 }, true],
    ] as const) {
      const ctx = await browser.newContext({ viewport, isMobile, deviceScaleFactor: isMobile ? 2 : 1, javaScriptEnabled: true });
      const page = await ctx.newPage();
      try {
        await page.goto(url, { waitUntil: "load", timeout: 30_000 });
        await page.waitForTimeout(800);
        const buf = await page.screenshot({ type: "jpeg", quality: 70, fullPage: opts.fullPage ?? false });
        shots.push({ label, url: await putFile(`${keyPrefix}/${label}-${Date.now()}.jpg`, buf, "image/jpeg") });
      } finally {
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
  }
  return shots;
}
