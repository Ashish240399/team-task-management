# TeamTrack API failure reporting

This is the proposed v1 contract for reporting failed HTTP requests to TeamTrack. Once implemented, any project backend can send a JSON event over HTTPS and authorized teammates can inspect it in **Projects → project → API Failures**. TeamTrack stores the details in MongoDB and serves them directly.

## What developers see

The list shows one row per failed request with the environment, HTTP method and route, status code, time of failure, and duration. It opens on **Open** failures across all environments, with an environment filter and newest failures first. Clicking a row opens its request and response details inside TeamTrack. The detail view includes the request ID when supplied, shows JSON as text, and displays **Body unavailable** when a body was omitted. The interface uses the app’s display timezone and includes the exact UTC timestamp in the detail view.

An administrator or a developer assigned to the project can read its failure records and select **Mark completed**. TeamTrack checks project access on every read and completion request. A completed failure moves to **Completed**, where its detail remains available for three days. An administrator can also select **Delete** to remove a failure permanently; a later retry of the same event still returns `200` with the original ID and does not recreate it. Requests made before a backend was integrated are outside the capture window.

## Retention

| Failure state | When TeamTrack deletes the record |
| --- | --- |
| Open | 14 days after the failure’s `occurredAt` timestamp. |
| Completed | 3 days after the first **Mark completed** action. If a developer completes a failure on day 13, it expires on day 16. |

TeamTrack hides expired records immediately and MongoDB removes them in the background. Clicking **Mark completed** again preserves the original deletion deadline. TeamTrack keeps a small delivery receipt containing IDs and an expiry until one hour after the original 14-day intake window closes, so a delayed retry cannot recreate a deleted failure. The receipt contains zero request or response content. Both collections are excluded from TeamTrack’s JSON backup. [MongoDB TTL indexes](https://www.mongodb.com/docs/manual/core/index-ttl/)

## 1. Create a reporting key

Generate a different 32-byte random key for each backend and environment that reports to TeamTrack. Run this on a trusted machine and copy the key directly to the backend’s secret store. The second output line is the SHA-256 digest of the key string. Use it in the TeamTrack configuration.

```sh
node -e 'const c = require("node:crypto"); const key = c.randomBytes(32).toString("base64url"); process.stdout.write(key + "\n" + c.createHash("sha256").update(key, "utf8").digest("hex") + "\n");'
```

In TeamTrack’s server environment, set `API_FAILURE_SOURCES` to a JSON array of entries shaped like this. Use the project ID from the TeamTrack project URL and the sending environment (`dev`, `preprod`, or `prod`).

```json
[
  {
    "keyHash": "<64-character lowercase SHA-256 hex digest>",
    "projectId": "507f1f77bcf86cd799439011",
    "environment": "preprod"
  }
]
```

Deploy TeamTrack with the updated configuration. On the reporting backend, set `TEAMTRACK_URL` to the TeamTrack base URL and `TEAMTRACK_ERROR_KEY` to the raw key. Keep these server-side. To rotate a key, deploy both digests for that scope, switch the backend to the new key, and remove the old digest after confirming delivery. Removing a digest and redeploying revokes that key.

### Reporting keys for the live TeamTrack site

Use the `dev`, `preprod`, or `prod` key for the environment where the failure occurred. All three send reports to the live TeamTrack URL. Find the raw key values in the Git-ignored `.env.api-failures.local` file at the repository root on the machine that set them up. Vercel stores the key digests in the TeamTrack Production `API_FAILURE_SOURCES` setting.

| TeamTrack project | `dev` key variable | `preprod` key variable | `prod` key variable |
| --- | --- | --- | --- |
| [Nxtgen Sales Agent](https://teamtrack-inky-three.vercel.app/projects/6b06cb68cf1fd0f8b38f4d97) | `TEAMTRACK_PROJECT_4D97_DEV_ERROR_KEY` | `TEAMTRACK_PROJECT_4D97_PREPROD_ERROR_KEY` | `TEAMTRACK_PROJECT_4D97_PROD_ERROR_KEY` |
| [Nxtgen Website V2](https://teamtrack-inky-three.vercel.app/projects/6b06caafcf1fd0f8b38f4d94) | `TEAMTRACK_PROJECT_4D94_DEV_ERROR_KEY` | `TEAMTRACK_PROJECT_4D94_PREPROD_ERROR_KEY` | `TEAMTRACK_PROJECT_4D94_PROD_ERROR_KEY` |

To send a `dev` test report for Nxtgen Sales Agent, run this from the repository root, then send the [sample request](#2-send-an-event) in the same terminal. For a different project or environment, use the matching variable from the table and set `environment` in the sample JSON to match.

```sh
. ./.env.api-failures.local
export TEAMTRACK_URL
export TEAMTRACK_ERROR_KEY="$TEAMTRACK_PROJECT_4D97_DEV_ERROR_KEY"
```

For an integration, set `TEAMTRACK_ERROR_KEY` to the matching raw value in the sending backend’s secret store and set `TEAMTRACK_URL` to `https://teamtrack-inky-three.vercel.app`. The earlier `qa` test reports appear under `dev` in the project’s API Failures tab.

## 2. Send an event

Send `POST /api/observability/v1/errors` with `Authorization: Bearer <TEAMTRACK_ERROR_KEY>` and `Content-Type: application/json`. The key determines the TeamTrack project and environment. If you include `environment` in the request body, it must match the key’s configured environment or TeamTrack returns `400 invalid_event`.

| Field | Accepted value |
| --- | --- |
| `eventId` | Required UUID v4. Create one per captured failure and reuse it for every delivery attempt. |
| `environment` | Optional `dev`, `preprod`, or `prod`. Must match the key. If omitted, TeamTrack uses the key’s configured environment. |
| `requestId` | Optional correlation ID, 1–128 characters, using letters, digits, `.`, `_`, `:`, or `-`. |
| `occurredAt` | Required UTC instant in `YYYY-MM-DDTHH:mm:ss.sssZ` form. Record the time the failed response completed. TeamTrack accepts events less than 14 days old and up to 5 minutes ahead of its clock. |
| `durationMs` | Required nonnegative safe integer. Measure elapsed time with the backend’s monotonic clock and round to milliseconds. |
| `request.method` | Required uppercase HTTP method, 1–16 ASCII letters. |
| `request.route` | Required normalized path or route template, 1–256 printable ASCII characters, starting with a single `/`. Omit the host, query string, and fragment. Spaces and backslashes are invalid. Use `/unmatched` if the framework has no route template. |
| `request.body` | Optional redacted JSON object, array, or `null`. Maximum 16 KiB once serialized as UTF-8 JSON. |
| `response.statusCode` | Required integer from `400` to `599`, using the status sent to the caller. |
| `response.body` | Optional redacted JSON object, array, or `null`. Same 16 KiB limit. |

The entire UTF-8 JSON event is limited to 64 KiB. The other top-level and nested envelope fields are strict. For a sample request, substitute a newly generated UUID and current UTC timestamp in this payload and save it as `event.json`, then run the command below with the backend’s environment variables set.

```json
{
  "eventId": "b516a4d4-27f2-4da2-9dfb-981df40bc125",
  "environment": "dev",
  "requestId": "req_7dd95f",
  "occurredAt": "2026-12-02T10:40:12.345Z",
  "durationMs": 184,
  "request": {
    "method": "POST",
    "route": "/api/orders/:id/confirm",
    "body": { "mode": "standard" }
  },
  "response": {
    "statusCode": 502,
    "body": { "code": "UPSTREAM_UNAVAILABLE" }
  }
}
```

```sh
printf 'Authorization: Bearer %s\n' "$TEAMTRACK_ERROR_KEY" |
  curl --silent --show-error --include \
    --request POST "${TEAMTRACK_URL%/}/api/observability/v1/errors" \
    --header @- \
    --header 'Content-Type: application/json' \
    --data-binary @event.json
```

| Result | Meaning | Sender action |
| --- | --- | --- |
| `201` with `{"id":"<record ID>","duplicate":false}` | Stored. | Acknowledge delivery. |
| `200` with `{"id":"<record ID>","duplicate":true}` | The same project, environment, and event ID was already accepted. TeamTrack returns the original ID, including when the failure record has since expired. | Acknowledge delivery. |
| `400` with `{"error":"invalid_event"}` | Malformed JSON, schema violation, or timestamp outside the accepted window. | Correct the producer or discard the expired event. |
| `401` with `{"error":"invalid_key"}` | Missing, invalid, revoked, or assigned to a deleted project. | Check the backend key and TeamTrack configuration. |
| `413` with `{"error":"payload_too_large"}` | Event or redacted body exceeded its size limit. | Fix body selection or omit the large body. |
| `415` with `{"error":"unsupported_media_type"}` | Send UTF-8 JSON without content encoding. | Fix the sender. |
| `503` with `{"error":"unavailable"}` | Ingestion is disabled or temporarily unavailable. | Retry with bounded backoff. Check configuration if it persists. |

## 3. Integrate with your backend

1. Start a timer when the request enters the backend and carry forward an existing request ID if available. At the response completion hook, send events for every HTTP `4xx` and `5xx` response the backend emits. If the API returns a domain error over HTTP `200`, it is outside this contract.
2. Use the framework’s matched route template. Build each body from an explicit allowlist of safe fields for that route. Prefer known error codes and small operational values. Keep credentials, authentication headers and cookies, payment data, personal data, raw URLs, and arbitrary user text out of the event. Omit bodies for unconfigured routes, binary or streamed responses, and oversized payloads. Measure the sanitized JSON bytes before enqueueing.
3. Enqueue the event from the completion hook and deliver it outside the original API response path. A long-running process can use a bounded in-process queue. On serverless, use the platform’s supported background lifecycle or an existing job queue so the runtime has time to send the event. Use a short timeout per attempt and at most three attempts with backoff. Retry network failures, `429`, and `5xx` with the same `eventId`. Treat `201` and `200` as success. Use an existing durable queue if events must survive a process restart.
4. Track send failures and dropped events in the reporting backend’s own logs using the event ID and failure status only. Keep the TeamTrack reporting endpoint outside this capture hook so delivery failures cannot generate more reports.

This Node.js 20+ example builds and sends one event. Call `sendFailure` from the worker or background hook. Map `result` to the completed response in your framework, and build `safeRequestBody` and `safeResponseBody` from approved fields before calling `buildFailure`.

```js
import { randomUUID } from "node:crypto";

export function buildFailure(result) {
  if (!Number.isInteger(result.statusCode) || result.statusCode < 400 || result.statusCode > 599) return null;
  return {
    eventId: randomUUID(),
    environment: result.environment,
    requestId: result.requestId,
    occurredAt: result.occurredAt.toISOString(),
    durationMs: Math.round(result.durationMs),
    request: {
      method: result.method,
      route: result.route,
      body: result.safeRequestBody,
    },
    response: {
      statusCode: result.statusCode,
      body: result.safeResponseBody,
    },
  };
}

export async function sendFailure(event, { baseUrl, apiKey }) {
  const response = await fetch(`${baseUrl.replace(/\/$/, "")}/api/observability/v1/errors`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(event),
    redirect: "error",
    signal: AbortSignal.timeout(2000),
  });
  if (response.status === 200 || response.status === 201) {
    return { outcome: "delivered", ...(await response.json()) };
  }
  await response.body?.cancel();
  return { outcome: response.status === 429 || response.status >= 500 ? "retry" : "rejected", status: response.status };
}
```

Network failures and timeouts reject the `sendFailure` promise. The worker handles those alongside returned `retry` outcomes. Configure the worker with `baseUrl: process.env.TEAMTRACK_URL` and `apiKey: process.env.TEAMTRACK_ERROR_KEY`. Reuse the event object for each attempt.

## 4. Verify the integration

Send two safe test events with a `preprod` key, one `404` and one `502`, each with its own event ID. Open **API Failures → Open → preprod** and confirm both events show their request and response details, status, and duration. Resend one event and expect a `200` and the same record ID. Mark the `404` completed and verify it moves to **Completed** with a deletion time three days after completion. The `502` should remain open with a deletion time 14 days after it occurred. Trigger a real failure and confirm the normal client still receives its original status and response. Verify a successful request creates no entry and a user outside the project cannot open the details.

TeamTrack limits and validates body fields at ingestion. The source service chooses which values are safe to send. [OWASP guidance on data to exclude](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html#data-to-exclude)
