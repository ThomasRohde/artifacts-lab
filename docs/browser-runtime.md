# What runs on your PC

The [browser version](browser.md) uses your existing Node.js installation and browser. Run `npx artifacts-lab@4.1.0` on Windows with Node.js 24+ and npm. The npm package for version 3 contained a separate Windows launcher.

## Package and processes

* npm fetches one package through its configured registry, proxy, authentication and certificate settings. The published package has no npm runtime dependencies, optional dependencies or lifecycle scripts. Use `npx --ignore-scripts artifacts-lab@4.1.0 --no-open` for manual launch. A populated npm cache including registry metadata supports `npx --offline artifacts-lab@4.1.0`.
* Node runs `host.cjs`, SQLite, local pipes and a compiler worker. Studio uses bundled TypeScript to compile project source. No app dependency installation takes place. Generated UI code runs inside the browser.
* On Windows, Lab asks Windows Explorer to open a temporary HTML document with the registered handler. It contains a single-use random proof submitted to the local server in a POST body. The file is removed after use, revocation, normal shutdown or 60 seconds. A crash can leave an inert file. No credential appears in the address, terminal output or command arguments. Use `--no-open` to skip opening a file.
* The consumer archive contains React, TypeScript, PDF.js, JavaScript for the Copilot connection, local search weights, examples and Ogg narration. `SBOM.json` lists component versions, licences, upstream integrity strings and file hashes. See also `THIRD-PARTY.txt` and `MODEL.md`. The development build uses esbuild-wasm. The published runtime excludes that compiler, WebAssembly, Electron, native Node add-ons, installers and agent executables.

## Data and access

The host listens on IPv4 loopback. A static shell can load locally. Library data and mutations require an authenticated tab. The one-time launch proof issues a short-lived claim. A tab opened manually instead displays a number for confirmation in the starting terminal. The trusted Library keeps its session in `sessionStorage` for up to eight hours. Type `revoke` to disconnect browsers. Stopping the server invalidates all sessions.

The host checks Host, Origin and request headers, limits traffic and request sizes, and denies cross-origin API access. The only cross-origin launch POST accepts an unused proof via top-level form navigation. It cannot call the app API. A streaming POST carries events. Browser tabs opened by Lab can inherit a session from their opener. Preserve the loopback binding.

Generated apps run in sandboxed frames with opaque origins, a private message channel, grants tied to the view and separate preview data. Frame content security rules block direct fetches. Browser isolation has limits, especially for resource exhaustion. Review source and permissions before installing an app.

[Library files and backups](browser.md#keep-your-library) are readable by the local user. Use a private folder, including for temporary files. Trust includes the OS user, other processes acting as that user, the browser, extensions and anyone with access to the open tab or its developer tools. Different libraries don't separate OS accounts.

## Installed browser app

Installation is optional. The manifest, screenshots, icons and worker are served from the same loopback address. The browser creates the shortcut. It cannot start Node. The server remembers its port so the installed app, permissions and worker keep their origin across launches. A temporary port conflict leaves the preferred port intact. Use a distinct library and port for each independent instance.

The installed app can reopen during a live session. On installation the browser creates a non-exportable signing key in origin-scoped IndexedDB. A connected tab can associate its public key with a current session in server memory. Reopening the window requires a fresh signed, single-use 15-second challenge. A same-origin broadcast only signals that a window can try again. It contains no session or signature. This never extends the original eight-hour deadline. Revocation and stopping the server drop the association. Clearing site data removes the device key. The server never trusts display mode as proof of identity. All code with control of the same origin is trusted, including anything else that takes over that local address. Keep the browser profile and this PC private.

The [service worker](../work/lab-worker.js) caches a fixed list of public resources after connection. These are the reconnect screen, guide, lesson audio, icons and manifest. Each build identifies the cache by version and content, then retires previous Lab caches on activation. All private traffic, the shell, documents, app and preview code, requests with query strings and non-GET traffic bypass that cache. The reconnect screen replaces only a failed navigation when the local server cannot be reached. It never replaces an authentication or other HTTP error. The browser may evict these assets.

Optional alerts use local browser notifications with a single tag. Only a count of new attention items is shown. No account, title, payload, notification push endpoint or remote service is involved. Browser and Windows notification preferences also apply.

## Optional integrations

Lab loads its UI, search model, examples and guide locally. It needs no runtime CDN, GitHub release check or telemetry service. npm, browsers, agents and external connectors have their own network behavior.

* **Use my Copilot CLI** starts the installed GitHub client to check the selected login, eligible models and current allowance. Future visits to this Library can repeat the check until disconnected. Lab saves the account identifier and a fingerprint of the CLI location and home. Credentials stay with the client. A Studio request can share source, messages and attachments with the chosen provider and incur charges.
* The independently installed Windows Copilot CLI can unpack its own native helpers and WebAssembly. In tests, client 1.0.130-12 did this on first use. Lab sets its cache under `Profiles/Work/CopilotCache`. You can use local features without connecting the CLI.
* Explicit [connection settings](browser-integrations.md) can configure a separate CLI account, an additional Codex connection, a session-only API key or selected external tools. A Studio connection gives no automatic runtime access to installed apps.
* MCP connectors execute specified JavaScript entries in a separate Node process. Trust includes their dependencies and OS permissions. A digest covers only the entry file. Repository hooks run a stable local script with the existing Node executable. The browser host offers no PC Access, arbitrary shell, elevation or external HTTP Gateway listener.

## Verification

Compare the tarball integrity and npm provenance with the selected release. See the [build](../work/build.mjs), [archive checks](../tests/work-package.mjs), [Windows isolation job](../.github/workflows/work.yml) and [test ledger](editions.md). Run the network isolation harness only in disposable CI infrastructure.

Hosting this service for multiple people would require separate authentication, tenant-specific data, centrally enforced grants, credential handling and audited workers. The browser transport, broker and app contracts can be reused. This release runs locally.
