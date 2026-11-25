type Browser = { location: { href: string; replace(url: string): void } };

export function redirectToLogin(browser: Browser = window) {
  const current = new URL(browser.location.href);
  if (current.pathname === "/login") return;
  const login = new URL("/login", current);
  login.searchParams.set("next", current.pathname + current.search + current.hash);
  browser.location.replace(login.toString());
}
