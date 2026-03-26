# Plugin Install Chain Hardening Design

Date: 2026-03-26
Topic: Make the published `@tencent-weixin/openclaw-weixin-cli` install flow succeed directly on Windows by hardening host resolution, plugin host-link repair, and Gateway restart recovery

## Summary

The current Windows install path for `npx -y @tencent-weixin/openclaw-weixin-cli@latest install` fails in two places that should be handled automatically:

- the installer can fail to locate the host `openclaw` package root, so it skips creating the plugin's `node_modules/openclaw` link
- the installer then calls `openclaw gateway restart`, which fails when the `OpenClaw Gateway` scheduled task exists but is disabled

This design hardens the install chain at both boundaries. The installer becomes responsible for reliably locating a usable host package and repairing the plugin's `node_modules/openclaw` link during install. OpenClaw becomes responsible for treating a disabled Windows Gateway task as a recoverable state during restart. The user-facing install command stays the same.

For the install-chain goal, this design supersedes the narrower 2026-03-25 repair-script-only design. A post-failure repair script may still exist as an operational fallback, but it is no longer the primary fix.

## Problem Statement

Observed Windows behavior on the affected machine:

- `npx -y @tencent-weixin/openclaw-weixin-cli@latest install` logged `无法定位宿主 openclaw 包根目录，跳过 symlink 创建`
- the plugin later failed to load because `openclaw/plugin-sdk/channel-config-schema` could not be resolved from the plugin directory
- `openclaw/plugin-sdk/channel-config-schema` is exported by the installed OpenClaw host package, so the failure is link discovery/repair, not a missing SDK surface
- the installer then failed again because `openclaw gateway restart` hit a registered but disabled `OpenClaw Gateway` scheduled task

These failures are currently coupled to ordinary install usage. A user can follow the documented install path and still end up with a broken plugin and a failed restart, even though both states are mechanically recoverable.

## Goals

- Keep the existing user command unchanged:
  - `npx -y @tencent-weixin/openclaw-weixin-cli@latest install`
- Make install succeed directly on supported Windows setups without requiring a separate repair script or manual symlink creation.
- Ensure plugin runtime can resolve `openclaw/plugin-sdk/*` immediately after install.
- Make `openclaw gateway restart` recover from a disabled scheduled task instead of surfacing that state as a fatal install failure.
- Keep the install flow safe to rerun and safe to upgrade over time.

## Non-Goals

- Replacing the current OpenClaw install method or changing the public install command.
- Removing the existing scheduled-task based Gateway model on Windows.
- Adding a general-purpose plugin dependency repair system beyond the host `openclaw` link.
- Making the plugin self-heal at module-import time by reaching into arbitrary host internals.
- Fixing every historical local environment drift case in a single change; this design focuses on the verified install-chain failures above.

## Audience and Scope

Primary audience:

- OpenClaw maintainers working on Windows install and restart flows
- maintainers of `@tencent-weixin/openclaw-weixin-cli`

Affected surfaces:

- published installer package: `@tencent-weixin/openclaw-weixin-cli`
- OpenClaw Windows daemon restart path

This is a coordinated design across two release surfaces. The installer fix alone improves the current failure, but the intended outcome is a durable one-command success path, so both surfaces are in scope.

## Design Overview

### Responsibility Split

Installer responsibilities:

- discover the correct host `openclaw` package root using a robust resolver
- verify that the resolved host exposes the required plugin SDK subpaths
- create or repair the plugin-local `node_modules/openclaw` link during install
- call `openclaw gateway restart` after plugin files and host link are in a known-good state

OpenClaw responsibilities:

- treat a disabled `OpenClaw Gateway` scheduled task as a recoverable condition
- enable or recreate the task before attempting `/Run`
- preserve the existing startup-folder fallback behavior for task-missing or task-install failures

This split keeps install-time filesystem repair in the installer and service-state recovery in the host, which is the layer that owns `gateway restart`.

## Detailed Design

### 1. Host Package Root Resolution

The current installer host resolution is too narrow. It walks up from the `openclaw` binary realpath and only succeeds when that directory shape looks exactly like the expected npm global layout.

The new installer resolver should align with the strategy already present in OpenClaw's package-root detection:

- start from the resolved `openclaw` command path when available
- support Windows command shims and symlinked wrappers
- walk ancestor directories looking for a candidate `package.json`
- support fallback signals such as `process.cwd()` only when command-based derivation is inconclusive
- stop only after checking all supported derivation paths

Resolution is not considered successful until the candidate host package passes validation.

### 2. Host Validation

Checking only `package.json.name === "openclaw"` is insufficient. The installer must verify the actual runtime contract it needs.

Validation requirements:

- the candidate root contains `package.json` with `name: "openclaw"`
- the package exports or physically resolves the required plugin SDK subpath used by the plugin install flow
- the validation target for this incident is `openclaw/plugin-sdk/channel-config-schema`

If host discovery finds a package named `openclaw` but the SDK subpath is not resolvable from that root, the installer must reject that candidate and continue searching.

### 3. Plugin Host-Link Repair During Install

Once the installer has a validated host root, it must ensure the plugin can resolve it from its own runtime directory.

Target path:

- `<pluginDir>/node_modules/openclaw`

Repair behavior:

- create `node_modules` if absent
- create the host link if absent
- if the link already exists and points at the validated host root, treat it as success
- if the path exists but points elsewhere, replace it with the validated target
- if the path exists as a real directory or file, stop with an actionable error rather than deleting user content implicitly

The operation must be idempotent. Re-running install should not leave duplicate structures or degrade an already-correct link.

On Windows, the implementation should prefer the most reliable link type for standard user environments and npm-managed plugin directories. A directory junction is the expected default unless later verification proves a different link type is required.

### 4. Windows Gateway Restart Self-Healing

OpenClaw's Windows restart path currently handles missing-task scenarios and startup-folder fallback, but it does not recover from a task that exists and is disabled.

The new restart behavior should be:

1. query the `OpenClaw Gateway` task
2. if the task is missing, preserve the existing create-or-fallback behavior
3. if the task exists but is disabled, attempt to enable it
4. if enabling fails, attempt to reinstall or recreate the task using the existing task-install path
5. after a successful enable or recreate, run the task
6. if task execution still cannot be recovered, use the existing startup-folder fallback when supported

The restart command should return success once one supported launch path has been confirmed, rather than failing early on the first disabled-task error.

### 5. End-to-End Install Flow

The intended Windows install flow becomes:

1. install or update plugin files into the user plugin directory
2. resolve a validated OpenClaw host package root
3. create or repair `<pluginDir>/node_modules/openclaw`
4. perform any existing plugin registration or config writes
5. call `openclaw gateway restart`
6. OpenClaw restart self-heals a disabled task if necessary
7. installer reports success

The flow is only considered complete if steps 2 through 6 succeed. Silent link-skipping is no longer acceptable because it leaves the plugin broken while presenting install as partially complete.

## Error Handling

Installer errors must remain actionable and path-specific.

Installer failure cases:

- no usable OpenClaw host package can be located
- a host package is found but does not expose the required plugin SDK path
- plugin `node_modules/openclaw` cannot be created or repaired
- `gateway restart` fails after all host-side recovery paths are exhausted

OpenClaw restart failure cases:

- scheduled task query fails unexpectedly
- task exists but cannot be enabled or recreated
- startup fallback is unavailable or also fails

Each error must identify the failed recovery stage so maintainers can distinguish:

- host discovery failure
- host validation failure
- plugin link repair failure
- disabled-task recovery failure
- launch failure after recovery

## Testing Strategy

### Installer Tests

Add or extend tests for:

- host resolution from Windows command shim paths
- host resolution from symlinked or wrapped `openclaw` entrypoints
- rejection of `openclaw` candidates that lack the required SDK subpath
- creation of a missing plugin host link
- idempotent success when the correct link already exists
- repair of an incorrect link target
- repeated install runs against the same plugin directory

### OpenClaw Windows Tests

Add or extend tests for:

- `gateway restart` when the scheduled task exists and is enabled
- `gateway restart` when the task exists but is disabled and can be enabled
- `gateway restart` when enable fails and task recreation succeeds
- `gateway restart` when task-based recovery fails and startup fallback succeeds
- failure reporting when all supported recovery paths fail

### Live Verification

On a Windows machine matching the reported failure:

1. disable the `OpenClaw Gateway` scheduled task
2. remove or break the plugin's `node_modules/openclaw` link
3. run `npx -y @tencent-weixin/openclaw-weixin-cli@latest install`
4. verify the plugin directory contains a working `node_modules/openclaw`
5. verify `openclaw/plugin-sdk/channel-config-schema` resolves from the plugin context
6. verify Gateway restart succeeds without manual task repair
7. rerun the same install command and verify it remains successful

## Rollout Plan

Recommended release order:

1. release the OpenClaw host change that makes Windows `gateway restart` recover from disabled tasks
2. release the updated `@tencent-weixin/openclaw-weixin-cli` with the hardened host resolver and link repair

This order reduces the chance that a new installer reaches a host that still surfaces disabled tasks as a fatal condition.

## Risks and Trade-Offs

- The change spans two independently released surfaces, so incomplete rollout can temporarily leave only half the chain improved.
- Making the installer replace a wrong path under `node_modules/openclaw` must be done carefully to avoid deleting unrelated user content.
- Tight validation on the SDK subpath can reject unusual but otherwise functional layouts if the validation logic is implemented too literally.

These trade-offs are acceptable because silent install success with a broken plugin is worse than a precise failure, and the Gateway disabled-task state is already known to be mechanically recoverable.

## Alternatives Considered

### Installer-Only Fix

Pros:

- fastest user-visible improvement for the current install command

Cons:

- leaves `openclaw gateway restart` brittle for this and other install paths
- does not address the platform-owned disabled-task failure mode

### Host-Only Fix

Pros:

- centralizes recovery inside OpenClaw

Cons:

- current published installer still emits link-resolution failure and leaves the plugin broken before restart

### Combined Fix

Pros:

- directly addresses both verified failure points
- preserves the existing user command
- gives the highest chance of durable success for future installs

Cons:

- requires coordinated testing and release sequencing

The combined fix is the recommended design.

## Success Criteria

The design is successful when all of the following are true on Windows:

- the user can continue using `npx -y @tencent-weixin/openclaw-weixin-cli@latest install`
- install no longer skips host link creation when OpenClaw is correctly installed
- the installed plugin can resolve `openclaw/plugin-sdk/channel-config-schema` immediately after install
- `openclaw gateway restart` succeeds even when the scheduled task starts in a disabled state
- repeating install remains successful and does not require manual cleanup

## Open Questions

No open design questions remain for the first implementation pass. If future work generalizes plugin host-link repair for all third-party installers, that should be handled as a follow-up design rather than expanding this scope.
