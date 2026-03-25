# Plugin Host Link Repair Design

Date: 2026-03-25
Topic: Repeatable one-click repair for missing plugin host package links after plugin reinstall on Windows

## Summary

Third-party plugin installs can leave `node_modules/openclaw` missing inside user-installed plugin directories under `~/.openclaw/extensions`. When that happens, plugins that import `openclaw/plugin-sdk/*` fail to load even though the host package is installed globally and resolvable from the OpenClaw CLI entrypoint.

This design adds a user-owned PowerShell repair script that can be run after plugin install or reinstall to restore the expected host package link for one plugin or all installed plugins. The script is intentionally narrow: it repairs link state, reports what it changed, and prints next-step hints. It does not install plugins, edit plugin code, or restart the gateway automatically.

## Problem Statement

Observed failure mode on Windows:

- A plugin reinstall completed successfully, but the installer logged that it could not locate the host `openclaw` package root and skipped symlink creation.
- The affected plugin then failed to load with `Cannot find module 'openclaw/plugin-sdk/channel-config-schema'`.
- Manually creating `~/.openclaw/extensions/<plugin>/node_modules/openclaw` as a directory junction to the global `openclaw` package immediately fixed module resolution.

This is operationally fragile because plugin reinstalls can repeat the same failure and require manual filesystem repair.

## Goals

- Provide a repeatable one-command repair flow for missing or broken plugin host package links on Windows.
- Support both targeted repair for one plugin and bulk repair across all user-installed plugins.
- Keep the repair safe to run repeatedly without changing already-correct links.
- Produce output that is clear enough to use interactively and script against later.

## Non-Goals

- Automatically wrapping or replacing the upstream plugin installer.
- Restarting the OpenClaw gateway or performing channel login automatically.
- Repairing arbitrary plugin dependency trees beyond `node_modules/openclaw`.
- Modifying globally installed npm packages or plugin source code.

## User Experience

The repair entrypoint will be a PowerShell script stored under the user-owned OpenClaw home:

`%USERPROFILE%\.openclaw\scripts\Repair-OpenClawHostLink.ps1`

Planned invocation modes:

- `.\Repair-OpenClawHostLink.ps1 -All`
- `.\Repair-OpenClawHostLink.ps1 -Plugin openclaw-weixin`
- `.\Repair-OpenClawHostLink.ps1 -All -WhatIf`
- `.\Repair-OpenClawHostLink.ps1 -All -Verbose`

The script will require explicit scope through either `-All` or `-Plugin`. It will not default to bulk modification when called without parameters.

## Design

### Inputs

Parameters:

- `-All`: repair every plugin under `~/.openclaw/extensions`
- `-Plugin <name>`: repair exactly one plugin directory
- `-Force`: replace an incorrect existing link or an occupied path after explicit opt-in
- `-WhatIf`: preview changes without writing them
- `-Verbose`: emit discovery and decision details

### Discovery Flow

1. Resolve the user OpenClaw home and extensions directory.
2. Locate the global `openclaw` package. Preferred order:
   - derive from the resolved `openclaw` command when the command shim clearly points at the global npm install tree
   - fall back to the active global npm root when the command-based derivation is unavailable or ambiguous
3. Validate that the located host package is usable for plugin SDK imports.
4. Resolve target plugin directories from `-Plugin` or `-All`.
5. Limit bulk repair targets to directories that look like installed plugins, such as directories containing `package.json` or `openclaw.plugin.json`.
6. For each target plugin, inspect `<plugin>/node_modules/openclaw`.

### Repair Rules

For each targeted plugin:

- If `<plugin>/node_modules` does not exist, create it.
- If `<plugin>/node_modules/openclaw` is absent, create a directory junction to the global host package.
- If the path already exists and resolves to the correct target, report `AlreadyCorrect`.
- If the path exists but points elsewhere, report the mismatch and replace it only when `-Force` is provided.
- If the path exists as a real directory instead of a link, do not delete it by default; report `Skipped` unless `-Force` is provided.
- If a scanned directory does not satisfy the plugin-directory heuristic, ignore it and do not report it as a repair target.

Windows repair will use a directory junction rather than a symbolic link because junction creation is more broadly compatible with standard user shells and does not depend on developer mode.

### Output Contract

Per-plugin status values:

- `Fixed`
- `AlreadyCorrect`
- `Skipped`
- `Failed`

The script will print a summary block with total scanned, fixed, already-correct, skipped, and failed counts.

Exit codes:

- `0`: successful run with only `Fixed` and `AlreadyCorrect`
- `1`: one or more plugin repairs failed
- `2`: invalid parameters or host package discovery failed before repair could start

### Post-Repair Hints

The script may print non-binding hints after a successful repair:

- `openclaw gateway restart`
- `openclaw channels login --channel <plugin>` for known channel plugin workflows when a specific plugin was targeted

These are hints only. The script will not execute them automatically.

## Error Handling

The script must surface actionable messages for:

- missing `openclaw` CLI command
- unresolved global `openclaw` package root
- missing extensions directory
- missing target plugin directory
- inability to create `node_modules`
- inability to create or replace a junction
- an occupied target path when `-Force` was not provided

Error messages should name the affected path and the operation that failed.

## Safety Properties

- Re-running the script against an already-correct plugin must be a no-op.
- The script must not remove occupied paths unless `-Force` was explicitly requested.
- The script must not write outside the targeted plugin directories and the script's own temporary scope.
- The script must not depend on the gateway process state.

## Testing Strategy

### Script-Level Tests

Use isolated temporary directories to validate:

- missing link creates the expected junction
- existing correct link remains unchanged
- incorrect link is reported and only replaced with `-Force`
- occupied real directory is skipped without `-Force`
- `-WhatIf` produces the expected plan without writing
- host package discovery failures return exit code `2`

### Live Verification

On the affected Windows environment:

1. Remove or rename the plugin's `node_modules/openclaw` junction.
2. Run the repair script for that plugin.
3. Verify `import('openclaw/plugin-sdk/channel-config-schema')` works from the plugin directory.
4. Verify `openclaw channels login --channel openclaw-weixin --help` no longer fails on plugin load.

## Open Questions

No open design questions remain for the initial version. If a future upstream installer hook becomes stable, that should be treated as a separate follow-up design rather than folded into this script.
