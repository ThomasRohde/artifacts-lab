# Agents, models and billing

A development agent changes a draft when the user asks. A runtime agent answers text requests from an artifact. Pick the first in Studio and the second in Settings or App settings. In Work the runtime picker is disabled. Read the model, identity and cost label before sending. Stop and refresh Connections if the displayed account is unexpected.

## Choose a development model

In **Settings → New apps in Studio**, choose a development agent and model. Each agent remembers its own selection for new briefs and imports in this profile. Choose the default entry to follow the agent’s current default or first eligible model. The separate **AI inside installed apps** setting controls runtime requests. Existing projects keep their own settings.

Click the model beside a Library or Studio prompt to change the model, effort or mode. Switching agents clears incompatible effort and account details. Lab asks for a handover when required. An unavailable saved model requires a new selection.

## Which route should I choose?

| Route | Creating and editing in Studio | AI inside an app |
| --- | --- | --- |
| Codex with ChatGPT | Uses the local Codex app server and the models it reports. Check the subscription identity in Connections. | Available for eligible Personal accounts with approval. |
| Claude Code | Uses the signed-in development CLI and its model aliases. | Disabled. |
| Antigravity | Uses the local `agy` client and its advertised model list. Account identity may be undisclosed. | Disabled. |
| GitHub Copilot | Requires a direct CLI sign-in and confirmed included usage. Work requires a matching policy and login. | Disabled for native Copilot. |
| Copilot with an OpenAI API key | Personal only. Text requests use the chosen OpenAI model and incur separate API charges. | Text and JSON requests with explicit metered access. |

**Installed** means Lab found a client. **Signed in** reflects the client's account state. A policy or allowance check can still block a signed-in route. A verified badge reflects a completed turn in this process. Models, usage limits and permissions can change. Check Connections before using a new account.

## Set up or repair a connection

Install the official Windows CLI for the agent you want. Use the vendor’s sign-in outside Lab. Personal setup commands are `codex login`, `claude auth login`, `agy login` and `copilot login`. Return to **Connections → Refresh**. The host resolves native executables and does not run npm wrappers or a login shell. See [CLI authentication](https://docs.github.com/en/copilot/how-tos/copilot-sdk/auth/authenticate) and [Work policy](profiles.md) before configuring a managed account.

Personal uses the Copilot CLI’s Windows sign-in through the SDK. Work keeps a separate managed home with no Personal credential-store access. **Quota exhausted** means the CLI is signed in. Check the usage and reset time in Connections. Refresh after renewal or explicitly select another route. Signing in again will not replenish the allowance.

For Copilot, the Lab checks direct user/account authentication, host and expected identity, filters out disabled and non-Copilot models, and fails closed if included usage cannot be confirmed or paid overage might apply. Checks repeat before sending. Desktop and CLI account settings can differ. The Lab never reads a Desktop secret. A failed request retains its input on the timeline. Use **Review & retry** after renewal or select a different connection and review the handover.

## Choose a Personal OpenAI key explicitly

1. In **Connections → GitHub Copilot → Add key**, enter a local label, the exact GPT model ID for your account and the key. Saving uses Windows protected storage and makes no inference request. The label is user-supplied, not proof of API account identity.
2. Select **Copilot · OpenAI API** in the Library or Studio. Verify the route in the composer. Queued work keeps its selected route unless you approve a handover. This is separate from **Codex · ChatGPT**. A key never becomes an automatic fallback.
3. To enable it in an installed artifact choose the metered route explicitly under **Runtime AI**. Read the outgoing text. **Allow once** can incur a charge. **Always allow** asks you to confirm future charges for that app, key and model. YOLO never authorizes payment. An interrupted or cancelled call can already have been billed.
4. Remove or replace a key from Connections. A new key receives a new route ID. Existing queued and runtime references stop until reviewed.

The host binds a single GPT model to an OpenAI Responses provider. The SDK session has GitHub inference disabled and no logged-in GitHub fallback. The host supplies a token to the selected provider through the SDK’s bearer callback. Image use for this route is disabled until verified. The Lab makes no automatic second repair turn for paid keys. A provider may apply its own token accounting or retries. Only this Personal BYOK combination is implemented. No user-configurable service endpoints, general key forwarding or silent substitutions.

## Session and tool boundaries

Every turn starts an isolated working directory and a fresh provider session. Lab persists the visible history, the current source, short recent context and explicitly approved handovers locally. Cross-provider handovers transfer the reviewed summary, draft and indicated queued context. Earlier screenshots and raw chat stay behind. This does not resume a vendor’s entire hidden session.

For development and runtime AI, Codex uses an ephemeral read-only thread and checks that inherited MCP tools have been disabled. Claude Code uses restricted structured print mode with no tools or persisted session. Antigravity uses ACP plan mode, declines client permissions and exposes its advertised model options. The CLI itself remains a trusted external program. Copilot disables inherited hooks, extensions, MCP and tool availability and declines tool requests. The UI shows observed deltas, summaries, warnings, reported usage, file changes and host validation. No raw internal reasoning or fabricated tool traces. The deliberate restrictions mean there is no general interactive terminal or arbitrary package installation inside Studio.

See [the adapters](../src/agents), [Copilot tests](../tests/copilot-local.ts) and [permission fixture](../tests/copilot-session.test.ts).

## Codex account services

A Personal app can read supported usage windows via [Codex App Server](https://learn.chatgpt.com/docs/app-server#6-rate-limits-chatgpt). The broker uses `account/rateLimits/read` in a separate process with ChatGPT authentication. It returns window duration, used percentage and reset time, plus plan when reported. This does not start a model turn. Missing ChatGPT caps, invoices and costs cannot be inferred. For weekly-only accounts the compatibility response places the weekly reading in the second slot. New apps should use the duration fields.

A separate [token activity read](https://learn.chatgpt.com/docs/app-server#7-token-usage-chatgpt) uses `account/usage/read`. The host verifies the active ChatGPT identity, checks the account binding shared with allowance readings and returns only supported counts and dates. A signed-in CLI and a Personal policy that permits Codex usage are required. No conversation, prompt, API key, credential or account identifier is included in the result. A failed read does not try another account or start a model turn. A remembered allowance or refresh grant does not authorize token history. [SDK fields and grant notifications](sdk.md#codex-token-activity) describe the separate permission.

The connector path queries `mcpServerStatus/list`, selects unambiguous available tools marked read-only and excludes plugin tools, signed-out services and tools marked destructive. The annotation is a discovery hint, never a permission. On an approved call the host opens an ephemeral read-only session, checks identity and the service definition again, and runs `mcpServer/tool/call` without a model turn. A listed tool can still be offline or require its own authorization. An app cannot read a provider token or a connector configuration through this interface. Changes to the observable identity or tool binding require review. The underlying service may have its own independent account.
