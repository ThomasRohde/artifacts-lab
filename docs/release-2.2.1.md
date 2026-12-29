## One Windows build, two ways to launch

Artifacts Lab 2.2.1 keeps the Windows installer and the [npm launcher](https://www.npmjs.com/package/artifacts-lab/v/2.2.1) in sync. Each stable GitHub release now triggers npm Trusted Publishing. The launcher checks the signed installer checksum and verifies the runtime files before opening Lab.

Your apps, settings and shortcuts stay in place. This patch changes distribution and leaves the SDK and app data format unchanged.

### Get 2.2.1

* **Already installed** — Open **Settings → Check for updates** and follow the update prompt.
* **New installation** — Download [Artifacts Lab 2.2.1 for Windows x64](https://github.com/ThomasRohde/artifacts-lab/releases/download/v2.2.1/Artifacts-Lab-2.2.1-Setup-x64.exe). Setup adds a Start entry and enables in-app updates. The checksum is signed. The installer has no Windows Authenticode certificate.
* **From a terminal** — Run `npx artifacts-lab@2.2.1` with 64-bit Node.js 22 or later on Windows x64. If the matching build is already on your PC, the launcher reuses it.

For version 1.x, follow the [migration guide](https://github.com/ThomasRohde/artifacts-lab/blob/v2.2.1/docs/migration.md).
