## Installed apps open with their content visible

If Windows started an app hidden, opening its shortcut could leave you with a title bar and a blank window. Artifacts Lab 2.2.2 waits until Windows shows the window before attaching the app content. You no longer need to maximize and restore it.

The fix applies to all installed apps. It preserves saved window placement, app data and permissions. You can keep using your existing shortcuts.

### Get 2.2.2

* **Already installed** — Open **Settings → Check for updates** and choose **Update & restart**.
* **New installation** — Download [Artifacts Lab 2.2.2 for Windows x64](https://github.com/ThomasRohde/artifacts-lab/releases/download/v2.2.2/Artifacts-Lab-2.2.2-Setup-x64.exe). The checksum is signed. The installer has no Windows Authenticode certificate.
* **From a terminal** — Run `npx artifacts-lab@2.2.2` with 64-bit Node.js 22 or later on Windows x64.

For version 1.x, follow the [migration guide](https://github.com/ThomasRohde/artifacts-lab/blob/v2.2.2/docs/migration.md).
