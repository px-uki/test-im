# Zmail Mobile

Independent React Native Android client for the built-in demo account. This R-8
implementation supplies native login, a basic inbox and text reader, and a local
seven-day session. It never connects to a mailbox, API, website, or mail service.

**Device verification is pending. No installable APK is delivered by R-8 yet.**
The Android Release build and Android Lint pass; real process-restart checks
remain pending. The generated APK is unsigned; see
[the verification record](docs/testing/r8-verification.zh-CN.md). Filtering and
retained scroll position belong to R-9; the signed standalone APK belongs to R-10.

## Demo login

- Email: `admin@example.com`
- Password: `admin123`

The six packaged messages preserve the sender, subject, text, order and initial
read state from the Web demo at `4c7ff0d`. Dates use a fixed UTC anchor of
`2026-12-26T12:00:00Z` and display in device local time. Opening a message does not
mark it read. HTML, remote images and attachments are not executed or downloaded.

## Local checks

Run these commands separately from the repository root, with Node 22.18+ and
pnpm 10.34.5. The Node test loader uses the locked TypeScript compiler because
some device Node builds omit native TypeScript stripping. No new test framework
is used. Initial dependency resolution created the mobile-only lockfile; normal
setup uses the frozen lockfile below.

```sh
pnpm --dir apps/mobile install --frozen-lockfile --prefer-offline
pnpm --dir apps/mobile test
pnpm --dir apps/mobile type-check
pnpm --dir apps/mobile lint
pnpm --dir apps/mobile bundle
```

`bundle` validates the actual Android JS entry with two Metro workers. It produces
ignored generated files, not an APK or proof of Android runtime behavior.

## Android build prerequisites

The recorded target is Android 7.0 / API 24+ with `arm64-v8a` and `x86_64` ABIs.
React Native 0.76.9 retains API 24 support. React, CLI, RN plugins and Babel are
locked to compatible versions. There is no Expo, WebView, database, HTTP client,
navigation library or third-party storage package.

The native build needs JDK 17, Gradle, Android platform 35, Build Tools
35.0.0 and NDK 26.1.10909125. Verification used the platform-provided JDK
17.0.21.1 and Gradle 8.14.3 on PATH, with the prepared read-only Android SDK.
Keep HOME and PATH unchanged; do not download another toolchain or use another
app's runtime. Do not commit tools, caches, generated files, signing material,
local.properties or APKs.

On a machine where the declared Gradle executable is available:

```sh
pnpm --dir apps/mobile build
gradle --project-dir apps/mobile/android --max-workers=2 --no-daemon assembleRelease lintRelease
```

The release task embeds JS and Hermes bytecode via the RN Gradle plugin. The
scaffold does not yet configure a release test signature; R-10 must configure it
from the build environment and verify the final manifest and installed package.
The release manifest declares no permissions and disables app backup. Development
Metro startup is available through `start`, but is not the standalone offline
delivery path, and no debug network permission is supplied by this task.

## Ownership and failure handling

- `src/auth/controller.ts` is the sole session writer and gates every mail read.
  Persistence completes before login succeeds; startup restores before showing
  mail; logout immediately hides mail and clears durable state before succeeding.
  A storage failure blocks access and shows a retry action.
- `android/.../DemoSessionModule.java` commits one versioned record in app-private
  SharedPreferences on one serial executor. It stores schema, test identity and
  timestamps, never the password. There is no memory fallback.
- `src/App.tsx` uses native RN controls and subscribes to the tested controller.
  Foreground and read boundaries check expiry. The signed-in subtree unmounts on
  logout, removing its detail selection and Android back subscription. Late
  restore, login and read results cannot restore an old signed-in view.
- `src/contracts.ts` defines the local interfaces and imports only shared mail
  types. `src/demo/mailbox.ts` is a separate read-only snapshot; runtime code does
  not import Web/API source or consume production environment configuration.

Only `apps/mobile/` changes in this task. Source delivery targets
`px-uki/test-im` `main`; the node handles commits and pushes. Never push this work
to the upstream repository or `wf-mobile-26`.
