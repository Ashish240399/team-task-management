import { redirectToLogin } from "./session-navigation";

/** The browser sends its HttpOnly token; application code never reads the secret. */
export async function authenticatedFetch(input: RequestInfo | URL, init?: RequestInit) {
  const response = await fetch(input, { ...init, credentials: "same-origin" });
  if (response.status === 401) redirectToLogin();
  return response;
}
