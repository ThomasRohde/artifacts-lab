# Run Artifacts Lab through your npm registry

The npm release now includes the full Windows desktop. Your registry supplies the launcher and its matching Windows x64 package. Work can open even when GitHub Releases and every AI service are unavailable.

```powershell
npx artifacts-lab@2.3.0 --profile work
npx artifacts-lab@2.3.0 --profile personal
```

Use Windows x64 with 64-bit Node.js 22 or later and npm. Approve both `artifacts-lab@2.3.0` and `@trohde/artifacts-lab-win32-x64@2.3.0`. The first run downloads about 140 MB. Lab checks the publisher signature and the installed files. Subsequent launches reuse verified files. The npm Start shortcut works offline without Node or an npm cache.

**Updating an npm copy** — Quit the profile from its tray menu. Run `npx artifacts-lab@latest --profile work` or `--profile personal` from your normal npm environment. Settings shows the command for the active profile. Your configured registry determines which versions are available.

**Windows Setup** — The installer below works without Node. Registered 2.x Personal installations retain their existing GitHub update channel. Your apps, settings and data stay with their profile. If you have advanced a library, open it with that version or later.

Lab verifies publisher signatures independently of Windows. The installer has no Authenticode certificate. Follow your organization’s security policies.

[Enterprise deployment and troubleshooting](https://github.com/ThomasRohde/artifacts-lab/blob/v2.3.0/docs/enterprise.md) · [Verification](https://github.com/ThomasRohde/artifacts-lab/blob/v2.3.0/docs/npm-release.md) · [1.x migration](https://github.com/ThomasRohde/artifacts-lab/blob/v2.3.0/docs/migration.md)
