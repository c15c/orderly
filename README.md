# orderly.

A black-and-white receipt board for personal productivity. Static, dependency-free, and designed for GitHub Pages. The sample orders are fictional. The repository contains no workspace IDs, credentials or actual task contents.

## Publish to GitHub Pages
1. Create a dedicated repository called `orderly` on GitHub. A public repository can host the generic app source on GitHub Pages; do not add any work data or credentials.
2. Upload the contents of this folder, retaining `docs/index.html` and `docs/.nojekyll`.
3. In repository Settings > Pages, choose Deploy from a branch, `main`, `/docs`, then Save.
4. Open the URL displayed in Pages settings. Local mode works immediately. For a local preview open `docs/index.html` in your browser.

## Connect Notion (required for live operation)
Once configured, the app operates independently of ChatGPT, without an AI agent, OpenAI key or model calls. The browser polls the bridge every 60 seconds while the board is visible while the board is open. Notion owns the task data and every live status change. GitHub Pages is static and public by default. It cannot store a private Notion API token or execute a backend. The included `bridge/worker.mjs` is a separate Cloudflare Worker; it has not been deployed or tested against a live Notion workspace. It implements the Notion REST API version 2025-09-03. Configure a dedicated Notion internal integration with read/update access to only your Tasks database; confirm your company's policies before using work data in an external app.

1. Create an internal Notion integration and share the Tasks database with it. Obtain the data source ID (not the database ID).
2. Create a Cloudflare Worker and replace its source with `bridge/worker.mjs`. A starter `bridge/wrangler.toml` is included for CLI deployment. Set the following variables/secrets in the Worker settings:
   - `NOTION_TOKEN` (secret): integration token.
   - `NOTION_DATA_SOURCE_ID`: the data source ID, hyphenated UUID.
   - `ALLOWED_ORIGIN`: exact GitHub Pages origin such as `https://YOUR-USERNAME.github.io` (no path or trailing slash).
   - `BRIDGE_KEY` (secret): a unique randomly generated high-entropy key of at least 32 characters, e.g. generated locally with `openssl rand -hex 32`.
   - `TIME_ZONE`: optional, defaults to Australia/Brisbane.
   - `NOTION_ASSIGNEE_ID`: optional hyphenated Notion user ID to restrict tasks to one assignee. Recommended if the database is shared.
3. Deploy the Worker. In Orderly, open Settings and enter the Worker HTTPS URL and bridge key. By default, Remember connection on this device stores the bridge key in browser local storage so it survives tab and browser restarts. Untick it to use session-only storage. The Notion token never enters the browser. Use local board (disconnect) clears the saved bridge key. Only enable remembering on trusted devices; scripts on the same origin can read browser storage. Do not reuse this origin for untrusted websites; applications under the same origin share browser security boundaries. Use a dedicated origin if possible.

### Mapping and behaviour
The bridge uses the existing property names `Tasks` (title), `Project` / `Epic` (select), `Summary` / `Description` (rich text), `Due Date` (date), `Bucket` (select), `Status` (status), and optionally `Assignee` (people). No schema changes are required. This mapping was checked against the user's existing Tasks database schema. The actual database ID is deliberately omitted from public source; set it privately at deployment.

Dispatch rules (chosen for the first release): open orders with status To Do, Backlog, In Progress or Waiting are included when due today or earlier, Bucket is Today, or status is In Progress/Waiting. Bucket Delete is excluded. Waiting has its own view; Done and Cancelled are excluded from the remote active queue. Checklist items are direct top-level Notion to-do blocks (nested blocks and subtask relations are not included). Wait, Reopen, Complete and Delete update Status. The calendar-arrow button on open and waiting receipts moves the task to tomorrow (using the bridge time zone), updates Due Date and Bucket to Tomorrow, preserves Status (including Waiting), and hides the task until that date. Local mode defers locally. Deploy the updated Worker before using the new button. Delete sets Cancelled rather than permanently deleting the Notion page. Task details are read-only on the board. Ticket numbers reset daily and drag ordering is saved in this browser, separately for local and connected modes; neither changes Notion properties. Live mode refreshes every 60 seconds while the board is visible and has manual refresh. Completed live orders are retained only in memory during the current page session; Notion retains the completion status. In local mode, all orders persist in localStorage, including completed orders. Local and live modes are deliberately separate. New task creation is local-only; in live mode capture new tasks in Notion.

The bridge is intended for a single-user personal deployment, not an enterprise multi-user authentication system. It uses a private bearer key and exact-origin CORS, checks page membership and checklist parentage, and returns no task data without authentication. For production work usage use company-approved hosting, identity and access controls, rate limiting, security review and appropriate logging. Large boards may hit Notion API rate limits; this starter bridge retrieves top-level checklist blocks sequentially. Never put tokens, keys, private IDs or exported tasks into the public repository.
