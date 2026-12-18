/**
 * Service worker behaviour, run against public/sw.js with a fake worker scope:
 * pages and API responses are never cached; offline navigations get /offline.html;
 * hashed static assets are cached.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

type Handler = (e: { request: Request; respondWith: (p: Promise<Response | undefined>) => void; waitUntil: (p: Promise<unknown>) => void }) => void;

function load(online: boolean) {
  const store = new Map<string, Response>();
  const handlers: Record<string, Handler> = {};
  const fetched: string[] = [];
  const cache = {
    addAll: async (urls: string[]) => urls.forEach((u) => store.set(new URL(u, "https://app.test").pathname, new Response(`cached ${u}`))),
    put: async (req: Request, res: Response) => void store.set(new URL(req.url).pathname, res),
  };
  const self = {
    location: { origin: "https://app.test" },
    addEventListener: (type: string, h: Handler) => (handlers[type] = h),
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  const caches = {
    open: async () => cache,
    keys: async () => [],
    delete: async () => true,
    match: async (r: Request | string) => store.get(typeof r === "string" ? r : new URL(r.url).pathname),
  };
  const fetchFn = async (req: Request) => {
    fetched.push(new URL(req.url).pathname);
    if (!online) throw new TypeError("offline");
    return new Response("network", { status: 200 });
  };
  new Function("self", "caches", "fetch", fs.readFileSync(path.resolve("public/sw.js"), "utf8"))(self, caches, fetchFn);
  const run = async (url: string, init: RequestInit & { mode?: RequestMode } = {}) => {
    const { mode, ...rest } = init;
    const request = new Request(url, rest);
    if (mode) Object.defineProperty(request, "mode", { value: mode }); // Node refuses mode "navigate" in the constructor
    let responded: Promise<Response | undefined> | null = null;
    handlers.fetch({ request, respondWith: (p) => (responded = p), waitUntil: () => {} });
    return responded ? ((await responded) as Response) : ("passthrough" as const);
  };
  const install = async () => {
    let p: Promise<unknown> = Promise.resolve();
    handlers.install({ request: new Request("https://app.test/"), respondWith: () => {}, waitUntil: (x) => (p = x) });
    await p;
  };
  return { run, install, store, fetched };
}

describe("service worker", () => {
  it("precaches only the offline page and icons", async () => {
    const sw = load(true);
    await sw.install();
    expect([...sw.store.keys()].sort()).toEqual(["/icons/icon-192.png", "/icons/icon-512.png", "/offline.html"]);
  });

  it("serves pages from the network and never stores them", async () => {
    const sw = load(true);
    const res = await sw.run("https://app.test/reports", { mode: "navigate" });
    if (res === "passthrough") throw new Error("not handled");
    expect(await res.text()).toBe("network");
    expect(sw.store.has("/reports")).toBe(false);
  });

  it("shows the offline page when a navigation fails", async () => {
    const sw = load(false);
    await sw.install();
    const res = await sw.run("https://app.test/sales", { mode: "navigate" });
    if (res === "passthrough") throw new Error("not handled");
    expect(await res.text()).toBe("cached /offline.html");
  });

  it("does not touch API calls, other methods or other origins", async () => {
    const sw = load(true);
    expect(await sw.run("https://app.test/api/reports/stores?format=pdf")).toBe("passthrough");
    expect(await sw.run("https://app.test/sales/new", { method: "POST", body: "x" })).toBe("passthrough");
    expect(await sw.run("https://other.test/_next/static/a.js")).toBe("passthrough");
  });

  it("caches hashed static assets", async () => {
    const sw = load(true);
    await sw.run("https://app.test/_next/static/chunks/a1b2.js");
    await new Promise((r) => setTimeout(r, 0));
    expect(sw.store.has("/_next/static/chunks/a1b2.js")).toBe(true);
  });
});
