# Artifacts Lab 3.1.1

## Developer Pulse

* **Recognize disconnected repositories.** Keep a checkout’s history and its last known folder name when you remove an integration, even with Pulse closed. Local display names take precedence. Checkouts with matching names have short identifiers. You can label older history whose name was never saved in **Repositories**.
* **Get consistent Node test results.** Both `node --import tsx --test` and `node --test --import tsx` now appear under **Tests**. When the hook receives a supported summary, Pulse shows the outcome and counts. This applies to new events. Lab does not retain command text to reclassify past calls.

The updated Developer Pulse example displays saved names. Lab preserves installed apps and their edits. The Gateway test detection fix applies as soon as Lab updates.

The Tune my PC example also includes the Advisor, network checks, a saved storage map and right-click cleanup review.

## Install or update

Choose **Settings → Check for updates → Update & restart** or download [Windows x64 Setup](https://github.com/ThomasRohde/artifacts-lab/releases/download/v3.1.1/Artifacts-Lab-3.1.1-Setup-x64.exe). Setup ships with a signed checksum and has no Authenticode certificate.

On Windows with x64 Node.js 22 or later, run `npx artifacts-lab@3.1.1` once both packages reach your registry. npm supplies the Windows payload.

[Developer Pulse guide](https://github.com/ThomasRohde/artifacts-lab/blob/v3.1.1/docs/developer-pulse.md) · [Tune my PC guide](https://github.com/ThomasRohde/artifacts-lab/blob/v3.1.1/docs/tune-my-pc.md)
