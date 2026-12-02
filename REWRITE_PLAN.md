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

## Pieces

Order: pure helpers first, then pieces that only depend on earlier ones, then startup and orchestration last. `Api/` and `Shared/` stay in C#, so `Shared/User.cs` (claim lookup) is not a piece; the TypeScript models mirror the JSON shape in `Shared/Link.cs` and `Shared/LinkBundle.cs`.

- [ ] **1. Models** (`Client/ts/src/models.ts`)
  - Files: `Shared/Link.cs`, `Shared/LinkBundle.cs` (read-only reference; they stay)
  - Depends on: nothing
  - Does: `Link`, `LinkBundle`, `ClientPrincipal` types with the same JSON names, plus `newLink(url)` / `newLinkBundle()` (new GUID id, empty links).
  - E2E: all (shape of every API payload), mainly `publishes a list and lands on its public page`.
- [ ] **2. URL validation** (`NewLink.razor` `ValidateUrl`)
  - Files: `Client/Shared/NewLink.razor`
  - Depends on: nothing
  - Does: accepts http/https URLs, adds `http://` when missing, requires a dotted DNS host with a non-empty last label.
  - E2E: `rejects "…" as a link`, `accepts "…" and starts a new list`.
- [ ] **3. Link URL protocol** (`LinkBundleItem.razor` `GetUrlWithProtocol`)
  - Files: `Client/Shared/LinkBundleItem.razor`
  - Depends on: nothing
  - Does: prefixes `//` when a link has no `http://` or `https://`.
  - E2E: `shows the list and adds a protocol to bare links`.
- [ ] **4. Vanity URL check and publish rule** (`LinkBundleDetails.razor` `ValidateVanityUrl` character check, `PublishEnabled`)
  - Files: `Client/Shared/LinkBundleDetails.razor`
  - Depends on: 1
  - Does: letters, digits and dashes only (empty is valid); publish enabled only when valid and the list has links.
  - E2E: `checks the vanity URL characters and whether it is taken`, `asks anonymous users to log in before publishing`.
- [ ] **5. QR code request path** (`QrCodeItem.razor`)
  - Files: `Client/Shared/QrCodeItem.razor`
  - Depends on: nothing
  - Does: UTF-8 Base64 encoding of the URL for `api/qrcode/{encoded}`.
  - E2E: `shows a QR code for the list`.
- [ ] **6. Link list operations** (`StateContainer.cs` add/delete/update/reorder)
  - Files: `Client/StateContainer.cs`
  - Depends on: 1
  - Does: pure add, delete, copy title/description/image, and reorder (index clamped to the end).
  - E2E: `keeps links in order, deletes them, and remembers them after a reload`, `fills in a new link with its Open Graph title and description`.
- [ ] **7. Debouncer**
  - Files: `Client/Utils/Debouncer.cs`
  - Depends on: nothing
  - Does: restarts a timer on each call and runs only the last action after the delay (300 ms in use).
  - E2E: `checks the vanity URL characters and whether it is taken`.
- [ ] **8. Theme preference**
  - Files: `Client/Shared/ThemeSwitcher.razor`, `Client/wwwroot/index.html` (inline theme script)
  - Depends on: nothing
  - Does: reads/writes `preferredTheme` in localStorage (default `system`) and sets `data-theme` on `<html>`. Markup stays in Razor.
  - E2E: `switches and remembers the theme`.
- [ ] **9. Local storage for the draft list** (`StateContainer.cs` load/save)
  - Files: `Client/StateContainer.cs`
  - Depends on: 1
  - Does: loads and saves the `linkBundle` JSON in localStorage.
  - E2E: `keeps links in order, deletes them, and remembers them after a reload`.
- [ ] **10. API client** (`api/oginfo`, `api/links`, `api/user`, `.auth/me`, `api/qrcode`)
  - Files: `NewLink.razor`, `LinkBundleDetails.razor`, `Pages/Edit.razor`, `Pages/MyLists.razor`, `Pages/Public.razor`, `Shared/NavBar.razor`, `Shared/QrCodeItem.razor`
  - Depends on: 1, 2, 5
  - Does: `fetch` wrappers for each call, with the 20 s Open Graph timeout, "taken" check on 200, POST vs PUT on publish. Likely too many call sites for one run; split per endpoint if needed (person-led for the call-site swaps).
  - E2E: `fills in a new link with…`, `checks the vanity URL…`, `publishes a list…`, `lists my lists…`, `deletes a published list`, `shows the list…`, `shows a QR code…`, `shows the user in the nav bar`, `offers an unknown vanity URL as available`.
- [ ] **11. Application state store (person-led)**
  - Files: `Client/StateContainer.cs`, every component that subscribes to `OnChange`
  - Depends on: 1, 6, 9, 10
  - Does: shared singleton with change events, update pool for in-flight Open Graph lookups, current user. Too connected: every component reads it.
  - E2E: nearly all.
- [ ] **12. Drag-and-drop sorting (person-led)**
  - Files: `Client/Shared/SortableList.razor`, `SortableList.razor.js`, `LinkBundleItems.razor`
  - Depends on: 6, 11
  - Does: wires Sortable.js to the model and reverts the DOM so Blazor owns the render. Tied to the Blazor render cycle.
  - E2E: `keeps links in order, deletes them, and remembers them after a reload`.
- [ ] **13. Components and pages (person-led)**
  - Files: all `Client/Shared/*.razor`, `Client/Pages/*.razor`, `*.razor.css`, `MainLayout`
  - Depends on: 2–12
  - Does: markup, routing (`/`, `/s/new`, `/s/edit`, `/s/mylists`, `/{vanityUrl}`), modals, navigation. Needs a UI framework decision first.
  - E2E: all.
- [ ] **14. Startup (person-led, last)**
  - Files: `Client/Program.cs`, `Client/App.razor`, `Client/wwwroot/index.html`, `Client/Client.csproj`
  - Depends on: 13
  - Does: root component, HttpClient base address (`API_Prefix`), DI, Blazor loader; removes Blazor and the C# bridge.
  - E2E: all.
