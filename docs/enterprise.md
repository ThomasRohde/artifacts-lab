# Deploy Artifacts Lab through an approved npm registry

> These instructions describe the 3.x Windows distribution. For 4.x use [the browser guide](browser.md) and [current release procedure](release-4.1.0.md).

## Start here

Use Windows x64 with an interactive desktop, .NET Framework 4.8, x64 Node.js 22 or later, and npm with npx. An ordinary Windows user needs permission to write and execute the application under Local AppData, run npm packages and the verified extraction helper, and write user shortcuts. Windows Setup is also available for computers without Node. Neither route requires a source checkout.

Open an empty directory in your usual approved npm environment. Choose one command.

| Goal | Command |
| --- | --- |
| Open your default Personal library | `npx artifacts-lab` |
| Start directly in Work | `npx artifacts-lab --profile work` |
| Choose Personal explicitly | `npx artifacts-lab --profile personal` |
| Pin a version and select Work | `npx artifacts-lab@3.1.1 --profile=work` |
| Check the registry’s default version | `npm view artifacts-lab version` |
| Upgrade Work to that version | `npx artifacts-lab@latest --profile work` |
| Reopen a cached copy offline | `npx --offline artifacts-lab --profile work` |

Approve the normal npm installation prompt if permitted. Options for npx itself precede the package. Profile arguments follow it. Supply the profile once. For a managed Work shortcut, deploy the explicit Work command. There is no separate machine default that can unexpectedly change which library a command opens.

**First use** downloads both packages through npm. The Windows package includes a compressed desktop. Lab verifies the signed list and installer, stages and checks the files, then checks the final runtime and opens your library. The guide (F1), local apps, settings and drafts are available even if no coding agent is available.

**Next time** use the profile’s Start menu entry or run npx again. npx checks the entire installed runtime before launching. A populated npm cache can reuse the package tarballs. A *fresh* cache retrieves both archives again even if Lab needs no new extraction. A cached npx version can also be older than the registry’s current default.

## Approve a release

Approve or mirror both package names at the same exact version. Preserve the original tarballs and the signed runtime inventory.

| Package | Compressed bytes for 3.1.1 | Contents |
| --- | ---: | --- |
| `artifacts-lab@3.1.1` | 7,593 | Node launcher, publisher public key, package metadata, licence and README |
| `@trohde/artifacts-lab-win32-x64@3.1.1` | 140,538,633 | Windows x64 setup payload, signed runtime inventory, package metadata, licence and README |

Compare the `dist.integrity` values served by your mirror with the release SHA-512 digests below.

| 3.1.1 archive | npm integrity |
| --- | --- |
| Launcher | `sha512-SY9Ypgmwabmxi0H9TpuzOPfKixWRUWXwKg+D7ZcvnbCBHNd4u+sLVdUWcWXCeRJlbnrycvgKu7jeTMLN03vIaA==` |
| Windows x64 | `sha512-tNS9sde2IqHfuJ4N7W4E8Tt/0oaWWX1Bob8nDoxAovRIf/hswfyguZT6uw3uS+YytcojRayt/s+G8XAdTEQZ1A==` |

Where supported by your registry, use `npm audit signatures` in a clean project with both exact packages installed. Look for an attestation from `ThomasRohde/artifacts-lab`, workflow `publish-npm.yml`, tag `v3.1.1` for each package. A mirror may keep the archives without serving attestations. In that case, verify provenance at intake and compare the mirrored digests after import. The built-in publisher signature remains available offline.

The **only** dependency is the exact Windows package. It declares `os: win32` and `cpu: x64`. No optional or native-install fallback, dependency tree, Electron downloader, install hook, Git client, GitHub account or GitHub token is required. npm lifecycle scripts can remain disabled. The repository’s private developer archive is a different, nonpublishable test fixture.

1. Choose a trusted upstream or staging repository. Permit both package names and exact versions, preserve npm integrity metadata and verify the SHA-512 values against the release test receipt. First ingest the Windows archive and verify retrieval through the client-facing URL. Then expose the launcher. Set your internal `latest` tag only after both are available.
2. Check request, response, scanner and cache limits. Allow at least 150 MB per archive plus registry transport overhead. An internal feed may reject PE files or impose a smaller cap even if the public registry accepts them. The [2.3.0 verification run](https://github.com/ThomasRohde/artifacts-lab/actions/runs/52478745452) used the actual 140,033,442-byte Windows archive from public npm. Check the limit on your internal feed separately.
3. Check both versions from an end user’s environment. `npm view artifacts-lab@3.1.1 dependencies dist.integrity` must name exactly `@trohde/artifacts-lab-win32-x64` at `3.1.1`. Run `npm view @trohde/artifacts-lab-win32-x64@3.1.1 os cpu dist.integrity`. Make sure metadata, tarball URLs, redirects and authentication endpoints all resolve through approved infrastructure. A mirror returning an external `dist.tarball` URL may still send npm outside the network.
4. Use the site’s existing [npm configuration](https://docs.npmjs.com/cli/v11/configuring-npm/npmrc/), proxy, CA trust and authentication. The launcher uses the default registry. The Windows package uses the same registry unless the site has mapped `@trohde:registry`. Ensure that any such mapping points to an approved registry that also serves the Windows package. Scoped package metadata requests may encode the slash as `%2f`. Configure credentials only with the registry’s approved mechanism. Avoid secrets in commands, tickets and logs. A project can supply its own registry or local binary. Use an empty, trusted directory with equivalent configuration when checking a clean deployment.
5. Budget for the 429,624,122-byte installed runtime, compressed archive in npm’s content cache, unpacked setup in npx’s working cache and temporary files. Plan for about **1 GiB free per new version** plus app data, any extra caches and security scanner overhead. During an upgrade the old version remains intact. A 140 MB transfer and two cached copies are different from a second extracted runtime. Verify free space on both the npm cache and application drives.

## Offline use and updates

npm owns the cache and any registry authentication. Use [npx offline mode](https://docs.npmjs.com/cli/v11/commands/npx/) with the **same registry URL, npm cache, compatible npm version and previously resolved package spec**. The cache must contain both archives and the metadata npm needs. A registry response with `Cache-Control: no-store` can leave npm unable to resolve even an already run package offline. `--offline` cannot discover later releases. Start shortcuts launch the already provisioned desktop without npm or the registry.

The running process remembers how it was launched. An **npm** launch shows the registry command in Settings and skips GitHub update checks. Lab cannot infer a terminal’s current directory, registry policy, sign-in or proxy context later. It does not read .npmrc to discover updates. Select the command to copy it. Check and update from your chosen terminal. A **registered Windows installation** retains its Personal Start link, user-approved installer updates and signed GitHub checks. Work never checks GitHub Releases. Starting a profile through npm cannot re-register Windows Setup.

Quit the profile from its tray menu before changing versions or channels. A matching launch activates the same host. A conflict asks you to quit the existing host. Work and Personal can run at the same time. If you have advanced a library using npm, an older Windows entry cannot reopen it. Start the newer npm version or install an approved Windows version at least as new. Do not edit the version marker. You can update one profile without upgrading the other.

The desktop is stored in `%LOCALAPPDATA%\Programs\Artifacts Lab\Versions\<version>-<digest>`. npm-owned Start entries point to that verified build with explicit profile and channel arguments. Installed app shortcuts follow the most recent compatible launch in their own profile. The installer uninstaller preserves npm-owned runtimes and profile data. npm cache cleanup does not uninstall a provisioned application. Manage any retention of older builds with the administrator after checking shortcuts and startup registrations.

## Work and network policy

Work is selected before opening the database, provider homes, shell session, logs, crash folder, background scheduler, tray and instance lock. Each profile has its own `%LOCALAPPDATA%\Artifacts Lab\Profiles\<profile>`. Code files may be shared. Credentials, databases, grants, queues, settings, app data, logs and jobs stay separate. This is application-level isolation under one Windows account. Use separate OS identities for protection from other processes running as that user.

Work starts with provider access, personal keys, handover, background activity and YOLO off. Only an explicit, valid machine policy with an expected account can enable GitHub Copilot. Restricted providers are skipped before discovery. A missing or malformed policy keeps conservative defaults. See the [policy implementation](../src/core/policy.ts) for the exact `HKLM\SOFTWARE\Artifacts Lab\WorkPolicy` schema. A managed Copilot sign-in and organization entitlement are separate from installation. No distribution choice grants a service licence or circumvents workplace policy.

| Feature | External services to consider |
| --- | --- |
| npm install, terminal version check and upgrade | The configured npm registry, its approved auth, redirects, proxy and CA infrastructure only. Options such as npm’s own checks are controlled by npm. No Lab telemetry. |
| Local startup, F1 and offline apps | No Lab distribution endpoint. Windows may independently apply security or reputation checks. An app requesting network services requires its own access. |
| GitHub Copilot (optional, only policy-approved agent in Work) | GitHub sign-in or managed enterprise host, `api.github.com` and plan-specific services under `*.githubcopilot.com`. Follow [GitHub’s Copilot allowlist](https://docs.github.com/en/copilot/reference/copilot-allowlist-reference). GitHub Releases assets can remain blocked. |
| Codex (Personal) | [OpenAI sign-in and ChatGPT](https://developers.openai.com/codex/auth), including `auth.openai.com` and `chatgpt.com`. Separately metered OpenAI API access, where selected, uses `api.openai.com`. |
| Claude Code (Personal) | Account sign-in and the [approved Claude Code service or gateway](https://code.claude.com/docs/en/network-config), normally `api.anthropic.com`. |
| Antigravity (Personal) | Google sign-in, `oauth2.googleapis.com` and plan-dependent Google APIs including `cloudcode-pa.googleapis.com`. Review [Google’s regional endpoints](https://antigravity.google/docs/business/networking/). |
| Agent discovery, connected services and installed apps | A permitted local CLI can contact its services for identity, available models and quota. Configured tools, profiles with enabled jobs, approved app endpoints and opening documentation can add destinations. |
| Registered installer updates | `api.github.com`, `github.com` and `release-assets.githubusercontent.com` for release metadata and signed installer assets. These are separate from the npm path. |

These are deployment boundaries and examples. Consult each service’s current allowlist and your identity provider. The isolated test uses a local npm mirror, synthetic profiles and no provider sign-in. It cannot certify a particular company’s proxy, SSO, execution controls, feed, endpoint protection or provider entitlement.

## Native program policy

Work blocks PC Access by default, including approved Personal programs. Both distribution paths include the Windows execution helper. Its presence does not enable native execution. A managed administrator can pin reviewed app IDs, builds, operations, runtimes and exact executable hashes. [Work controls](profiles.md#native-code-in-work) explain retention, elevated access and why directory-constrained policies deny native requests. Use OS controls or separate Windows identities where needed. Unsupported policy requirements must leave this capability disabled.

## Local development activity

An approved internal feed can provide both archives and the bundled examples. Once provisioned, the Gateway, hook helper and dashboard work locally without a package download, external AI request, public endpoint or registry sign-in per event. The agent itself can still require an approved network service. Lab does not authorize an agent on behalf of an employer.

The following example permits a local Codex observer on one checkout. Use it only as input to an administrator's [WorkPolicy review](profiles.md). The machine policy is a complete JSON document. Merge the reviewed fields with your existing policy before deployment. An invalid document disables access. The Work installation ID below is fictional. Substitute the actual ID of the approved installed copy shown in **Connections → Gateway → Capabilities and schemas**.

```json
{
  "providers": [],
  "localPackages": true,
  "background": true,
  "gateway": {
    "clients": ["repository"],
    "repositories": ["C:\\Development\\ApprovedProject"],
    "capabilities": ["4e18a1d3-d06b-431f-91fd-97a31a678da6/development.event"],
    "collection": true,
    "http": false,
    "mcp": false,
    "export": false,
    "retentionDays": 7
  }
}
```

1. Review the effects of `localPackages` and `background` on **all** Work apps. Install Pulse from the Work library with local packages permitted. Use an install-specific capability grant for the next step. A bare operation name applies across apps.
2. Restart Work after the administrator has applied the policy. Review the checkout, client and collection fields in Pulse. Work allows only the Codex repository adapter, with file references off. No Personal account, key or connector is imported. A client grant and agent-side trust are still required.
3. For an approved script, add `cli` to `clients` and the scoped `<installation-id>/development.summary` to `capabilities`, then authorize only that operation in Work. Use `--profile work` with the helper in the **Work** profile. Keep external tooling under organizational control. Anyone with full access to the same Windows account can potentially use that account’s local helper.
4. MCP and loopback HTTP each require the matching client kind, policy flag and user setup. Cross-app access also requires `sharing` and the `artifact` client kind. Work has no Gateway YOLO. A policy export flag cannot override native-file restrictions. Retention uses the shortest applicable limit. Revoke access or remove the observer before retiring a checkout.

See [Gateway](gateway.md) for authentication and [Developer Pulse](developer-pulse.md) for fields and removal. Windows tests use synthetic Work profiles. These checks do not certify a particular enterprise environment.

## Troubleshooting

| Symptom | Next step |
| --- | --- |
| npm reports `EBADPLATFORM` or `EBADENGINE` | Use Windows x64 with a supported x64 Node.js and current npm. Check `node -p "process.platform + ' ' + process.arch"`. |
| `E404`, `ETARGET` or missing Windows package | Confirm the configured registry offers both exact versions and a usable tag. Ask the feed owner to mirror the missing archive. |
| `E401` or `E403` | Renew the approved registry sign-in or request package approval. The launcher cannot fix registry authentication. |
| Timeout, DNS failure or certificate error | Check VPN and approved proxy and CA configuration with IT. Keep certificate verification enabled. |
| `ENOTCACHED` | Refill the same cache online from the approved feed when possible or use the existing Start shortcut. |
| `EINTEGRITY`, signature mismatch, invalid or unexpected runtime file | Stop. Check the registry’s SHA-512 against the release and try a fresh disposable cache. Have IT inspect the exact program directory. A damaged installed version needs a verified repair or a newer approved build. Keep library data intact. |
| Low disk space, locked folder, blocked executable | Quit the profile and free space. Check Local AppData, cache and temp access. Ask IT to review execution controls, including unsigned Windows binaries. |
| Invalid profile, unavailable library or running version conflict | Supply `--profile work` or `--profile personal` once. Quit the active profile in the tray before changing channel or version. Check access to that profile’s folder. Lab does not open a different profile on failure. |
| Copilot unavailable | Review Work policy, permitted CLI identity and service access in Connections. Keep using local apps and saved drafts. |

Errors during package resolution come from npm before Lab can start. Lab checks the local package pair, publisher signature, setup bytes when provisioning, exact runtime inventory and startup confirmation. It leaves mismatched program directories intact. See [packaging](packaging.md), [trust model](../SECURITY.md) and [release acceptance](npm-release.md).
