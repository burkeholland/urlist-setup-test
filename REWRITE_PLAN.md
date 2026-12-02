# Rewrite plan: C# (Blazor) to TypeScript

## Rules

- Goal: 100% of the `Client/` Blazor app in TypeScript, with nothing left running in C#. `Api/` and `Shared/` stay as they are.
- Translate first, redesign later. Keep behavior, APIs, and algorithms the same. Don't mix in unrelated fixes.
- Rewrite only the assigned piece. Replace the old implementation with a thin wrapper that calls the new code, and delete the old implementation in the same pull request.
- Check off the piece in this file in the same pull request.
- Keep the existing end-to-end tests running against the new code. Never change, delete, skip, or weaken them without explicit permission from a person.
- Never update snapshots, raise baselines, or add labels that bypass checks to make a rewrite pass.
- If main changes old code that this pull request replaces, carry that change into the new code. Don't restore deleted old code or drop incoming behavior to resolve a conflict.
- Run the focused checks for the piece and leave full test suites to CI. Report any checks you didn't run. Never approve or merge.
- Focused checks: from `Client/ts/`, run `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build`.
- Bridge: C# calls the TypeScript through the global `urlist` with `IJSInProcessRuntime` (inject `IJSRuntime` and cast), for example `((IJSInProcessRuntime)JS).Invoke<bool>("urlist.validateUrl", url)`, so synchronous C# methods stay synchronous. Use `InvokeAsync` only where the C# was already async.
- Build output: esbuild bundles `Client/ts/src/index.ts` as an IIFE named `urlist` into `Client/wwwroot/js/app/urlist.js` (git-ignored, built as part of the Client build). `Client/wwwroot/index.html` loads it with a plain `<script>` tag before `blazor.webassembly.js`.