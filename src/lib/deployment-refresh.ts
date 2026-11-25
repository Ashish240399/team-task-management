const REFRESH_KEY = "teamtrack:deployment-refresh";

type VersionBrowser = { location: { href: string }; sessionStorage?: Partial<Pick<Storage, "getItem" | "setItem">> };
export type RefreshBrowser = VersionBrowser & {
  location: { href: string; replace: (url: string) => void };
  caches?: { keys: () => Promise<string[]>; open: (name: string) => Promise<Pick<Cache, "keys" | "delete">> };
};

export function refreshUrl(href: string, version: string): string {
  const url = new URL(href);
  url.searchParams.set("_tt_build", version);
  return url.href;
}

export function shouldAutoRefresh(version: string, browser: VersionBrowser = window): boolean {
  if (new URL(browser.location.href).searchParams.get("_tt_build") === version) return false;
  try { return browser.sessionStorage?.getItem?.(REFRESH_KEY) !== version; }
  catch { return true; } // The URL also guards browsers that prohibit session storage.
}

export async function refreshDeployment(version: string, browser: RefreshBrowser = window): Promise<void> {
  try { browser.sessionStorage?.setItem?.(REFRESH_KEY, version); } catch { /* The URL still prevents loops. */ }
  const cleanup = async () => {
    try {
      if (browser.caches) {
        const names = await browser.caches.keys();
        await Promise.allSettled(names.filter(name => name.startsWith("teamtrack-")).map(async name => {
          const cache = await browser.caches!.open(name);
          const requests = await cache.keys();
          // Preserve offline.html, icons and the manifest: an unchanged worker
          // will not reinstall them after an ordinary application deployment.
          await Promise.allSettled(requests.filter(request => new URL(request.url).pathname.startsWith("/_next/static/")).map(request => cache.delete(request)));
        }));
      }
    } catch { /* Cache access must never prevent the user's refresh. */ }
  };
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try { await Promise.race([cleanup(), new Promise<void>(resolve => { timeout = setTimeout(resolve, 1000); })]); }
  finally { clearTimeout(timeout); }
  browser.location.replace(refreshUrl(browser.location.href, version));
}
