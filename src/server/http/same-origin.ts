import "server-only";

/** True when a browser mutation came from this app's own origin and was not declared cross-site. */
export function isSameOriginRequest(request: Request): boolean {
  const url = new URL(request.url);
  // Next can construct an internal localhost URL; Host retains the browser-facing authority.
  const expected = new URL(`${url.protocol}//${request.headers.get("host") ?? url.host}`).origin;
  return request.headers.get("origin") === expected && request.headers.get("sec-fetch-site") !== "cross-site";
}
