# Prepare for Artifacts Lab 3

**Windows Setup users** can install this patch from **Settings → Lab updates**. When Lab 3 becomes available, check again to see the upgrade. Earlier versions check for updates within their current major version only. The installer still requires your approval, and Lab still verifies the signed checksums before it runs.

This patch keeps SDK 2 and preserves your installed apps and profile settings. Quit any other running profiles before updating. The Windows installer has no Authenticode certificate.

**npm users** update directly through their registry. On Windows x64 with 64-bit Node 22 or newer and npm, run `npx artifacts-lab@2.3.2` or `npx artifacts-lab@2.3.2 --profile work`. Both packages use the same verified Windows runtime. The registry route needs no GitHub downloads.

[Enterprise guide](https://github.com/ThomasRohde/artifacts-lab/blob/v2.3.2/docs/enterprise.md) · [Verification](https://github.com/ThomasRohde/artifacts-lab/blob/v2.3.2/docs/npm-release.md)
