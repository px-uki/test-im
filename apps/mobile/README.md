# Zmail Mobile

Independent React Native Android client for the built-in demo account. It supplies
native login, all/unread inbox filtering, a text reader, retained list position on
page/system back, and a local seven-day session. It never connects to a mailbox,
API, website, or mail service.

R-10 configures a **test-signed standalone Release APK**, with embedded JS,
Hermes and native libraries. It does not need Metro, a computer or network access
to run. **Installation and runtime behavior on a real phone remain unverified.**
See the [R-10 artifact and verification record](../../docs/testing/android-app-verification.zh-CN.md)
for the built file, checksum, actual checks and pending device walkthrough.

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
pnpm --dir apps/mobile build --offline
pnpm --dir apps/mobile verify:apk
```

`test` includes authentication, mailbox and release configuration guards, with two
workers. `build` runs Release assembly (including JS/Hermes bundling) and full
Android Lint. `--offline` uses the prepared Gradle cache; on a fresh build host,
prepare the declared dependencies first. `verify:apk` checks the actual signature,
release mode, package/SDK/ABIs, embedded runtime, manifest and ZIP alignment.
These checks do not replace installation or runtime testing.

`bundle` is also available to validate the actual Android JS entry separately
with two Metro workers. It produces ignored generated files, not an APK.

## Android build prerequisites

The declared phone target is Android 7.0 / API 24+ with `arm64-v8a`; the APK also
includes `x86_64` for future emulator checks. The build targets API 35. These are
compatibility targets, not a list of tested devices. No phone model, Android
version or 16 KB memory-page device has been runtime-certified yet. 32-bit-only
ARM/x86 phones and Android below 7.0 are outside the package's support range.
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
pnpm --dir apps/mobile build --offline
pnpm --dir apps/mobile verify:apk
```

The release task embeds JS and Hermes bytecode via the RN Gradle plugin. Release
uses AGP's environment-local debug keystore as a test signature while explicitly
remaining non-debuggable. The key is generated outside the checkout; it and the
APK must not be committed. This is public demo/test signing, unsuitable for
production distribution. Rebuilding in a different environment can change the
certificate: retain the build key to update an installed copy, or uninstall the
old test app first (which clears its local demo session).

The merged manifest has no Internet, contacts or shared-storage permissions and
disables backup and cleartext traffic. AndroidX supplies an app-specific signature
permission for its internal receiver. Development Metro startup is available
through `start`; standalone delivery uses the Release artifact instead.

## Install and try the test APK

1. Retrieve `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`
   from the build machine. Compare SHA-256 with the R-10 verification record.
   The owner requested local artifact pickup; there is no public download URL,
   Git attachment or download server.
2. Transfer the file to the phone (USB, local file transfer, or another trusted
   transfer method). On the phone, open it with the file manager, temporarily
   allow that file manager to install unknown apps, and confirm installation.
   Restore that permission afterward. The app itself asks for no runtime permission.
3. Disconnect USB, stop Metro if it was running, turn on airplane mode and open
   **Zmail** from the launcher. Use the demo credentials above. Review all/unread
   mail, open a message, and return with both page and Android system back.
4. Force-stop Zmail in Android settings and reopen it: a valid session should
   restore the inbox (all messages, from the top). Logout, force-stop and reopen:
   the login page should remain. List position is retained during detail returns,
   not across process restarts. These phone checks are still pending.

If Android reports a signature conflict, remove the earlier test copy first;
if it reports an unsupported package, check API level and 64-bit ABI. Do not
disable Android package verification. Uninstalling clears all local demo data;
reinstalling and logging in resets the packaged demo experience. Reading a message
does not mark it read. The phone clock must be correct for seven-day session checks.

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

R-10 changes only Android packaging, mobile scripts/README and its verification
record under `docs/testing/`. Source delivery targets
`px-uki/test-im` `main`; the node handles commits and pushes. Never push this work
to the upstream repository or `wf-mobile-26`.
