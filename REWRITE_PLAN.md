# Rewrite plan: C# to TypeScript

## Rules

- Goal: 100% of this app in TypeScript, with nothing left running in C#.
- Translate first, redesign later. Keep behavior, APIs, and algorithms the same. Don't mix in unrelated fixes.
- Rewrite only the assigned piece. Replace the old implementation with a thin wrapper that calls the new code, and delete the old implementation in the same pull request.
- Check off the piece in this file in the same pull request.
- Keep the existing end-to-end tests running against the new code. Never change, delete, skip, or weaken them without explicit permission from a person.
- Never update snapshots, raise baselines, or add labels that bypass checks to make a rewrite pass.
- If main changes old code that this pull request replaces, carry that change into the new code. Don't restore deleted old code or drop incoming behavior to resolve a conflict.
- Run the focused checks for the piece and leave full test suites to CI. Report any checks you didn't run. Never approve or merge.
- Focused checks: `cd ts && npm ci && npm run typecheck && npm run lint && npm run test && npm run build` (or `npm run check` once installed), then `dotnet build Api` and `dotnet publish Client -c Release -o out` to confirm the C# side still builds with the new bundle.
- Bridge: Client C# calls TypeScript through Blazor JS interop on the global `urlist` object (`((IJSInProcessRuntime)JS).Invoke<T>("urlist.<name>", ...)` to keep sync helpers sync, `InvokeAsync` otherwise); rewritten UI components become light-DOM custom elements (no shadow DOM, so Bulma and E2E selectors keep working; each component's `.razor.css` moves into a bundled stylesheet scoped by the element's tag name, since Blazor's scope attributes won't be on TypeScript-rendered markup) that a thin Razor wrapper renders and wires up with JS interop and `DotNetObjectReference` callbacks. Api C# calls the `urlistApi` bundle in-process through the Jint JavaScript engine (added by the first Api piece) until the person-led Api host cutover replaces the C# Functions app with a Node.js one.
- Build output: `ts/build.mjs` (esbuild) bundles `ts/src/client/index.ts` to `Client/wwwroot/ts/urlist.js` (global `urlist`), which `Client/wwwroot/index.html` loads with a `<script>` tag before Blazor starts, and bundles `ts/src/api/index.ts` to `Api/ts/urlist-api.js` (global `urlistApi`), which is copied next to the Api binaries for Jint to load. Both are git-ignored and rebuilt by a `BuildTypeScript` target in `Client.csproj` and `Api.csproj`, so `dotnet build`/`dotnet publish` (and CI) always include them.

## Pieces

Work top to bottom. A piece can start once everything in its "Depends on" line is checked off. "E2E" names tests in `e2e/tests/urlist.spec.ts` as `group › test`. The E2E tests mock the whole Api, so Api pieces have no E2E coverage and must lean on unit tests. TypeScript model types (`Link`, `LinkBundle`, `ClientPrincipal`, `Claim`) go in `ts/src/shared/models.ts`, added by the first piece that needs them; the C# models in `Shared/` stay until the last piece.

### Pure helpers (no I/O, no shared state)

- [ ] **1. Link URL validation**
  - Files: `Client/Shared/NewLink.razor` (`ValidateUrl` only)
  - Depends on: nothing
  - Does: decides if typed text is a usable link. Adds `http://` if no scheme, then requires an http(s) URL with a DNS host that has a dot (ignoring `www.`) and a non-empty last label. Match .NET `Uri` parsing for these cases.
  - E2E: home page › rejects "…" as a link (6 cases); home page › accepts "…" and starts a new list (4 cases)
- [ ] **2. Link protocol helper**
  - Files: `Client/Shared/LinkBundleItem.razor` (`GetUrlWithProtocol` only)
  - Depends on: nothing
  - Does: prefixes `//` to links that don't start with `http://` or `https://`.
  - E2E: public list page › shows the list and adds a protocol to bare links
- [ ] **3. Vanity URL character check**
  - Files: `Client/Shared/LinkBundleDetails.razor` (the character check in `ValidateVanityUrl` only)
  - Depends on: nothing
  - Does: allows only letters, digits, and dashes. `char.IsLetterOrDigit` is Unicode-aware and works per UTF-16 unit, so match that (not just `[A-Za-z0-9]`).
  - E2E: building a list › checks the vanity URL characters and whether it is taken
- [ ] **4. Signed-in user mapping**
  - Files: `Shared/User.cs`, `Shared/ClientPrincipal.cs`, `Shared/Claim.cs`, `Shared/ClientPrincipalWrapper.cs` (types only)
  - Depends on: nothing
  - Does: picks the user name and avatar from provider-specific claims (google, github, twitter) and works out `IsLoggedIn`.
  - E2E: signed-in user › shows the user in the nav bar
- [ ] **5. QR code link encoding**
  - Files: `Client/Shared/QrCodeItem.razor` (the Base64 encoding only)
  - Depends on: nothing
  - Does: Base64-encodes the list URL as UTF-8 for the `api/qrcode/{encoded}` route.
  - E2E: public list page › shows a QR code for the list
- [ ] **6. Link reorder**
  - Files: `Client/StateContainer.cs` (`ReorderLinks` index math only)
  - Depends on: nothing
  - Does: moves a link from one index to another, clamping the target to the end of the list.
  - E2E: none drag links. Unit tests carry this piece.
- [ ] **7. Debouncer**
  - Files: `Client/Utils/Debouncer.cs`
  - Depends on: nothing
  - Does: runs only the last action after a quiet period, canceling earlier ones.
  - E2E: building a list › checks the vanity URL characters and whether it is taken
- [ ] **8. Api vanity URL and payload rules**
  - Files: `Api/Functions/CreateLinkBundle.cs` (`VANITY_REGEX`, `EnsureVanityUrl`, `ValidatePayLoad`), `Api/Functions/UpdateLinkBundle.cs` (`ValidatePayLoad`), `Api/Api.csproj`
  - Depends on: nothing. This is the first Api piece, so it also adds Jint and a small loader for `ts/urlist-api.js` (see Bridge).
  - Does: makes a random 7-character vanity URL when blank, checks the vanity URL pattern (.NET `\w` is Unicode, but JavaScript `\w` is ASCII even with the `u` flag, so spell out the Unicode categories `[\p{L}\p{Mn}\p{Nd}\p{Pc}]` and unit-test non-ASCII cases like `café`), and rejects bundles with no links.
  - E2E: none (Api is mocked)
- [ ] **9. Client principal header decoding**
  - Files: `Api/ClientPrincipalUtility.cs`
  - Depends on: 8
  - Does: decodes the Base64 JSON `x-ms-client-principal` header into a principal (case-insensitive property names).
  - E2E: none (Api is mocked)
- [ ] **10. Hasher**
  - Files: `Api/Hasher.cs`
  - Depends on: 8
  - Does: HMAC-SHA384 of `data + salt` with the key, as Base64; `Verify` compares hashes. Output must match byte for byte, since stored `userId` values depend on it. Jint has no Web Crypto, so use a pure-JS hash library.
  - E2E: none (Api is mocked)
- [ ] **11. Open Graph metadata extraction**
  - Files: `Api/Functions/GetOpenGraphInfo.cs` (HTML parsing, fallback chains, and relative image resolution only, not the HTTP calls)
  - Depends on: 8
  - Does: pulls title, description, and image from an HTML page using the same selector fallback order, and makes the image URL absolute. Needs a pure-JS HTML parser that runs under Jint.
  - E2E: none (Api is mocked)
- [ ] **12. QR code SVG rendering**
  - Files: `Api/Functions/GetQrCode.cs` (`QrCode.EncodeText(..., Ecc.Medium).ToSvgString(4, "#121212", "#F9FAFC")` only), `Api/Api.csproj` (drop `Net.Codecrete.QrCodeGenerator`)
  - Depends on: 8
  - Does: turns text into the QR code SVG. Add golden-output unit tests captured from the C# library.
  - E2E: none (Api is mocked)

### Client state

- [ ] **13. Theme switcher**
  - Files: `Client/Shared/ThemeSwitcher.razor`, `Client/Shared/ThemeSwitcher.razor.css`, the inline theme script in `Client/wwwroot/index.html`
  - Depends on: nothing (first UI piece, so it also adds the custom-element setup; see Bridge)
  - Does: reads and saves `preferredTheme` in localStorage, sets `data-theme` on `<html>`, and renders the light/dark/system menu.
  - E2E: theme › switches and remembers the theme
- [ ] **14. Saved list storage**
  - Files: `Client/StateContainer.cs` (`LoadLinkBundleFromLocalStorage`, `SaveLinkBundleToLocalStorage` only)
  - Depends on: nothing
  - Does: saves and loads the current list as JSON under the `linkBundle` localStorage key. Keep the same JSON shape so lists saved before the change still load.
  - E2E: building a list › keeps links in order, deletes them, and remembers them after a reload
- [ ] **15. State container (person-led)**
  - Files: `Client/StateContainer.cs`, `Client/Program.cs` (its registration)
  - Depends on: 4, 6, 14
  - Does: holds the current list, the signed-in user, and the links waiting on Open Graph info; adds, removes, updates, and reorders links; fires change events. Every component subscribes to it, so the C# wrapper must relay TypeScript change events to Blazor.
  - E2E: all tests under "building a list" and "signed-in user"

### UI components (leaf first)

- [ ] **16. Modal window and confirm dialog**
  - Files: `Client/Shared/ModalWindow.razor`, `Client/Shared/ModalWindow.razor.css`, `Client/Shared/ModalConfirm.razor`
  - Depends on: 13
  - Does: shows and dismisses a modal; the confirm dialog adds a title, prompt, and OK/Cancel callbacks.
  - E2E: signed-in user › deletes a published list
- [ ] **17. Login and import modals**
  - Files: `Client/Shared/ModalLogin.razor`, `Client/Shared/ModalLogin.razor.css`, `Client/Shared/ModalImport.razor`
  - Depends on: 15, 16
  - Does: login links for each provider that return to the current page; Twitter import link carrying the user details.
  - E2E: none (neither modal is opened by a test); check by hand
- [ ] **18. QR code view**
  - Files: `Client/Shared/QrCodeItem.razor`, `Client/Shared/QrCodeItem.razor.css`
  - Depends on: 5, 13
  - Does: fetches the QR SVG from the Api and shows it.
  - E2E: public list page › shows a QR code for the list
- [ ] **19. Read-only link card**
  - Files: `Client/Shared/LinkBundleItem.razor`, `Client/Shared/LinkBundleItem.razor.css`
  - Depends on: 2, 13
  - Does: shows a link's image (or the no-image fallback), title, description, and URL.
  - E2E: public list page › shows the list and adds a protocol to bare links
- [ ] **20. Editable link card and progress bar**
  - Files: `Client/Shared/LinkBundleItemEditable.razor`, `Client/Shared/LinkBundleItemEditable.razor.css`, `Client/Shared/ProgressBar.razor`, `Client/Shared/ProgressBar.razor.css` (`ProgressBar` is unused; translate as is)
  - Depends on: 15
  - Does: lets the user edit a link's title, description, and URL; shows a progress bar while Open Graph info loads; raises delete.
  - E2E: building a list › fills in a new link with its Open Graph title and description; building a list › keeps links in order, deletes them, and remembers them after a reload
- [ ] **21. New link box**
  - Files: `Client/Shared/NewLink.razor`
  - Depends on: 1, 15
  - Does: validates the typed link, raises it, refocuses the box, then posts to `api/oginfo` (20-second timeout) and fills in the link.
  - E2E: all "home page" tests; building a list › fills in a new link with its Open Graph title and description
- [ ] **22. Sortable link list (person-led)**
  - Files: `Client/Shared/LinkBundleItems.razor`, `Client/Shared/SortableList.razor`, `Client/Shared/SortableList.razor.css`, `Client/Shared/SortableList.razor.js`, `Client/wwwroot/js/sortable.min.js`
  - Depends on: 6, 15, 20, 21
  - Does: renders the list's links with drag-to-reorder (SortableJS) and delete. `SortableList` is a generic templated Razor component, so it has no clean wrapper boundary.
  - E2E: building a list › keeps links in order, deletes them, and remembers them after a reload (no test drags)
- [ ] **23. List details bar**
  - Files: `Client/Shared/LinkBundleDetails.razor`, `Client/Shared/LinkBundleDetails.razor.css`
  - Depends on: 3, 7, 15
  - Does: vanity URL and description inputs, debounced "already taken" check, and Publish (POST new, PUT existing) or "Login to Publish".
  - E2E: building a list › checks the vanity URL characters and whether it is taken; building a list › asks anonymous users to log in before publishing; signed-in user › publishes a list and lands on its public page
- [ ] **24. Nav bar**
  - Files: `Client/Shared/NavBar.razor`, `Client/Shared/NavBar.razor.css`
  - Depends on: 13, 15, 16, 17
  - Does: menu, "New" with clear-list confirm, My Lists link, user menu, login; on load fetches `.auth/me` and restores the saved list.
  - E2E: signed-in user › shows the user in the nav bar; theme › switches and remembers the theme; building a list › keeps links in order, deletes them, and remembers them after a reload

### Pages

- [ ] **25. Public list page**
  - Files: `Client/Pages/Public.razor`
  - Depends on: 15, 18, 19
  - Does: loads a list by vanity URL, shows it or the QR view, and offers a missing vanity URL as a new list.
  - E2E: all "public list page" tests; signed-in user › publishes a list and lands on its public page
- [ ] **26. My Lists page**
  - Files: `Client/Pages/MyLists.razor`, `Client/Pages/MyLists.razor.css`
  - Depends on: 15, 17
  - Does: loads the user's lists from `api/user`, shows cards, and opens one for editing or starts a new list.
  - E2E: signed-in user › lists my lists and opens one for editing; signed-in user › deletes a published list
- [ ] **27. New and Edit pages**
  - Files: `Client/Pages/New.razor`, `Client/Pages/Edit.razor`
  - Depends on: 16, 22, 23
  - Does: the list editor for new and published lists; Edit adds delete with confirm.
  - E2E: all "building a list" tests; signed-in user › lists my lists and opens one for editing; signed-in user › deletes a published list
- [ ] **28. Home and static pages**
  - Files: `Client/Pages/Index.razor`, `Client/Pages/Index.razor.css`, `Client/Pages/Migrate.razor`, `Client/Pages/Terms.razor`, `Client/Pages/Privacy.razor`
  - Depends on: 15, 21
  - Does: home banner with the new link box; Migrate, Terms, and Privacy content.
  - E2E: all "home page" tests

### Api endpoints

- [ ] **29. Open Graph endpoint (person-led)**
  - Files: `Api/Functions/GetOpenGraphInfo.cs`
  - Depends on: 11
  - Does: fetches the page with browser-like headers, follows one redirect, falls back to `/favicon.ico`, and returns the filled-in link. Outbound async HTTP through Jint needs a person to design.
  - E2E: none (Api is mocked)
- [ ] **30. Read endpoints (person-led)**
  - Files: `Api/Functions/GetLinkBundle.cs`, `Api/Functions/GetLinkBundlesForUser.cs`
  - Depends on: 9, 10
  - Does: gets one list by vanity URL; gets the signed-in user's lists by hashed user and provider. Async Cosmos DB calls through Jint need a person to design.
  - E2E: none (Api is mocked)
- [ ] **31. Write endpoints (person-led)**
  - Files: `Api/Functions/CreateLinkBundle.cs`, `Api/Functions/UpdateLinkBundle.cs`, `Api/Functions/DeleteLinkBundle.cs`
  - Depends on: 8, 9, 10, 30
  - Does: creates (409 on taken vanity URL), updates, and deletes lists, checking the owner hash and provider.
  - E2E: none (Api is mocked)

### Startup and orchestration

- [ ] **32. Client startup and routing (person-led)**
  - Files: `Client/Program.cs`, `Client/App.razor`, `Client/Shared/MainLayout.razor`, `Client/Shared/MainLayout.razor.css`, `Client/_Imports.razor`, `Client/Client.csproj`, `Client/wwwroot/index.html`, `Client/staticwebapp.config.json`, `.github/workflows/e2e.yml` (build step)
  - Depends on: 13–28
  - Does: replaces the Blazor host, router, and layout with a TypeScript entry point and router, and removes Blazor. The new build must still write the site to `out/wwwroot` so the E2E tests run unchanged.
  - E2E: all
- [ ] **33. Api host cutover (person-led)**
  - Files: `Api/Program.cs`, `Api/Api.csproj`, `Api/host.json`, `Api/CosmosSystemTextJsonSerializer.cs`, `Api/HttpRequestDataExtensions.cs`, `Api/Functions/GetQrCode.cs` (route glue), `swa-cli.config.json`
  - Depends on: 8–12, 29–31
  - Does: moves the Api to a Node.js Azure Functions app (same routes, auth levels, status codes, and JSON that omits nulls), wires Cosmos and hasher settings, and removes Jint and the C# Functions project.
  - E2E: none (Api is mocked); check against a real deployment
- [ ] **34. Remove the shared C# project (person-led)**
  - Files: `Shared/*.cs`, `Shared/Shared.csproj`, `BlazorStaticWebApps.sln`, `.vscode/launch.json`, `.vscode/tasks.json`, `README.md` (setup steps)
  - Depends on: 32, 33
  - Does: deletes the last C# code and updates dev setup docs so nothing runs in C#.
  - E2E: all
