# R-10 安卓测试 APK 交付与验证

日期：2026-12-27。本轮复核源码基线：`76f1f68`。
批准需求：`4908850e-9e2a-5450-a8e0-78b21124ddd4` v1，R-10。

## 第四次返工复核（2026-12-27）

工作区起始干净，无合并冲突。复用既有打包与成品检查脚本，重新生成本机可取走的
APK；只更新本记录，没有修改应用行为、依赖声明或锁文件，没有提交或推送。
本节及“本轮本机产物”为当前证据；后面的历史记录不代表本轮执行结果。

| 本轮实际命令 | 结果 |
| --- | --- |
| `pnpm --dir apps/mobile verify:apk`（构建前） | 退出 1，APK 不存在，复现评审 #1。 |
| `pnpm --dir apps/mobile install --frozen-lockfile --prefer-offline` | 退出 0，659 个包复用 store，下载 0，锁文件未变。 |
| `pnpm --dir apps/mobile test` | 退出 0，32 项通过、0 失败、0 跳过，并行上限 2。 |
| `pnpm --dir apps/mobile type-check` | 退出 0。 |
| `pnpm --dir apps/mobile lint` | 退出 0。 |
| `node --import ./apps/mobile/tests/register.mjs --test --test-concurrency=2 packages/mail-core/tests/delta-sync.test.ts packages/mail-core/tests/optimistic.test.ts` | 退出 0，5 项通过。 |
| `pnpm --dir apps/mobile build --offline` | 退出 0，`BUILD SUCCESSFUL in 2m 36s`，67 项任务执行；包含 `assembleRelease` 和完整 `lintRelease`，Android Lint 为 0 errors、4 warnings。未下载工具链。 |
| `pnpm --dir apps/mobile verify:apk`（构建后） | 退出 0，v2 测试签名、Release 模式、包名／SDK／ABI、内嵌运行代码、离线清单及 ZIP 对齐通过；路径和校验值见下文。 |
| `pnpm --dir web install --frozen-lockfile --prefer-offline` | 退出 0，668 个包就绪，下载 0，锁文件未变。 |
| `pnpm --dir web type-check` | 退出 0，实际执行项目声明的 TypeScript 检查。 |
| `pnpm --dir web lint` | 退出 0；ESLint 为 0 errors、6 warnings，i18n 与对比度守卫通过；插件目录不存在，registry 守卫按既有逻辑跳过。未放宽配置。 |
| `pnpm --dir web build` | 退出 0，Next.js 生产编译、TypeScript、86 个静态页面生成完成；Proxy manifest 与 route bundle budget 守卫全部通过，最大路由为 `/console/mailboxes`，1,149,929 raw bytes。 |

评审 #1 已补齐实际 APK；评审 #2 已补齐 Web 类型、规范和构建的有效通过证据。

mail-core 独立类型检查仍按未答复步骤保留待完成，未重复请求或执行；移动端类型
检查与共享模块测试不等同该项。Web Vitest 按续办要求不重试。Web 共享浏览器验收
本轮未执行，未启动 PostgreSQL/API/Web 服务或发送邮件。真机安装、断网冷启动及
完整体验按负责人决定继续待设备验证，不能用 APK 静态检查代替。
不能宣称全量检查或 R-10 真机验收全部通过。没有故意保留运行中任务或服务。

## 第三次返工复核历史（2026-12-27，未通过）

`git status --short` 退出 0、无输出，没有合并冲突。本轮只更新验证记录，
没有修改应用行为、依赖或锁文件，没有提交或推送。

| 本轮实际命令 | 结果 |
| --- | --- |
| `pnpm --dir apps/mobile exec tsc --noEmit -p ../../packages/mail-core/tsconfig.json` | 按获准原命令执行，退出 254，`Command "tsc" not found`；不算类型检查通过。 |
| `pnpm --dir web type-check` | 退出 1，`tsc: not found`，提示 `node_modules missing`。 |
| `pnpm --dir web lint` | 退出 2，项目依赖缺失，实际调用 ESLint 6.4.0，无法找到其识别的配置；未进入后续规范检查。没有更改项目配置来适配系统旧工具。 |
| `pnpm --dir web build` | 退出 1，`cross-env: not found`，未开始 Next.js 构建。 |
| `pnpm --dir apps/mobile verify:apk` | 退出 1，`app-release.apk (No such file or directory)`；当前工作区没有可取走的 APK，下面历史大小和校验值不能作为本轮产物依据。 |
| `node --test --test-concurrency=2 apps/mobile/android/release.test.mjs` | 退出 0，2 项通过、0 失败、0 跳过；仅证明打包配置断言，不证明成品或安装。 |

缺少 TypeScript 执行依赖已通过平台提问一次，未收到答复；依照续办要求不重复
询问、不安装或下载工具，保留待补。上一轮 Vitest 缺失问题也不重试或重复提问。
Web 全量测试、共享浏览器验收、移动端完整检查和构建仍待依赖准备后执行；
本轮没有启动临时 PostgreSQL/API/Web，未触碰现有数据库，也未发送邮件。
**评审 #6 / K-3 尚未解决，不能标记全量检查或 R-10 交付通过。**
真机安装、离线冷启动及完整体验继续按负责人决定待设备验证。
没有故意保留运行中任务或服务。

## 上轮返工复核历史（2026-12-27）

本轮基线为 `30fce56`，`git status --short` 退出 0、无输出，无合并冲突。
已重新生成本机可取走的 APK，修复评审 #1 的产物缺失问题。没有修改应用代码或
构建配置，仅复用现有构建并更新本记录。**K-3 仍有下列待人工决定的检查，不能
标记整体验收通过。** 下文“首次交付历史实跑记录”不代表本轮重新执行。

| 本轮实际命令 | 结果 |
| --- | --- |
| `pnpm --dir apps/mobile verify:apk`（构建前） | 退出 1，`app-release.apk (No such file or directory)`，复现评审 #1；同时提示移动端依赖缺失。 |
| `pnpm --dir apps/mobile install --frozen-lockfile --prefer-offline` | 退出 0，659 个包全部复用 store，下载 0，锁文件未变。 |
| `pnpm --dir apps/mobile test` | 退出 0，32 项通过、0 失败、0 跳过，并行上限 2。 |
| `pnpm --dir apps/mobile type-check` | 退出 0。 |
| `pnpm --dir apps/mobile lint` | 退出 0。 |
| `node --import ./apps/mobile/tests/register.mjs --test --test-concurrency=2 packages/mail-core/tests/delta-sync.test.ts packages/mail-core/tests/optimistic.test.ts` | 退出 0，5 项通过。 |
| `pnpm --dir apps/mobile build --offline` | 退出 0，`BUILD SUCCESSFUL in 1m 14s`，67 项任务执行，包含 `assembleRelease` 与完整 `lintRelease`；Android Lint 为 0 errors、4 warnings。离线构建，没有下载新工具链。 |
| `pnpm --dir apps/mobile verify:apk`（构建后） | 退出 0，测试签名 v2、非调试模式、包名／SDK／两种 ABI、内嵌运行代码、离线清单和 ZIP 对齐全部通过；当前产物标识见下文。 |

下述 APK 现已保留在本机构建目录，大小、校验值均由本轮成品检查实际读取。
上一轮 Web Vitest 返回 `Command "vitest" not found`，依赖准备问题仍待答复；
mail-core 独立类型检查权限也仍待决定，两者本轮均未重试或重复请求。
待平台准备声明的依赖后，仍须完成 Web 全量测试、类型检查、规范检查、构建及
`web/e2e/inbox-mobile.e2e.ts` 既有共享验收，并完成 mail-core 独立类型检查。
真实 API 验收可按负责人已批准的方式使用本任务隔离临时 PostgreSQL、测试数据
和仅限本机的服务；本轮尚未启动这些服务，也未接触已有数据库或发送邮件。
真机安装、冷启动和离线完整体验继续按负责人决定保留待验证。
本轮仅更新本文，未修改应用行为，未提交或推送，未保留运行任务。

## 交付方式与支持范围

按负责人本次决定，APK 留在这台 Linux 的项目构建目录，由负责人本机取走；
不提交 APK 或密钥到 Git，不上传，不启动下载服务。节点负责源码提交与推送，
目标仅为 `https://github.com/px-uki/test-im.git` 的 `main`。

应用为 Zmail，包名 `com.zmail.mobile`，版本 `0.1.0` / versionCode `1`。
声明兼容目标为 Android 7.0 / API 24+ 的 `arm64-v8a` 手机；同时打入
`x86_64` 库供后续模拟器验证，编译与目标 SDK 为 35。
32 位 ARM/x86 手机和 Android 7.0 以下不在支持范围内。
目前没有经真机验证的机型或系统版本，16 KB 内存页设备也未验证。

这是隔离演示包：内置测试账号和六封邮件，只有登录、全部／未读、阅读、
两种返回、七天会话恢复和退出；不连接真实邮箱，不收发邮件，不下载附件。
打开邮件不改变其已读状态，列表位置只保留在同一进程内的详情往返中。

## 本轮本机产物（第四次返工，可本机取走）

相对路径：`apps/mobile/android/app/build/outputs/apk/release/app-release.apk`。
完整路径：

```text
/home/wf/.config/ZGI/worknode-rs/workspaces/run-fa6a7e8b4f6d8e449ad892f8ef559fd44f5c5f1ec5fde6a9a5a1a7ac38b6cce5/checkout/apps/mobile/android/app/build/outputs/apk/release/app-release.apk
```

文件大小：**27,728,472 字节**。
SHA-256：`36464fe2d2f1d3cc741c20213761ea0b66a6512236b0694163f65d13a29d359e`。
测试证书 SHA-256：`86021ccb7cfaff7e3487a46eee04bac1a8f17d54b78dd07c9240145dff20afef`。
以上标识由本轮 `verify:apk` 实际读取；APK 已保留在该构建目录，由负责人本机取走。
重新构建后必须重新计算，不承诺字节可复现；历史校验值不能用于本轮包。
构建目录受现有 `.gitignore` 保护，不属于源码交付。

## 构建与成品检查

从仓库根目录逐条执行：

```sh
pnpm --dir apps/mobile install --frozen-lockfile --prefer-offline
pnpm --dir apps/mobile test
pnpm --dir apps/mobile type-check
pnpm --dir apps/mobile lint
pnpm --dir apps/mobile build --offline
pnpm --dir apps/mobile verify:apk
```

本轮使用 PATH 上平台准备的 JDK 17.0.21.1、Gradle 8.14.3、pnpm 10.34.5
及 `ANDROID_HOME` 下 SDK 35 / Build Tools 35.0.0 / NDK 26.1.10909125。
未安装或下载另一份工具链，未更改 HOME/PATH，依赖与锁文件未变。
Gradle 使用 `--offline` 优先复用已有缓存；首次配置的新构建机仍需准备依赖。
构建与 Node 测试的并行上限均为 2。

Release 使用 Android Gradle Plugin 在构建环境管理的 debug keystore
作**测试签名**，同时显式设置 `debuggable false`，不启用开发支持。
这不是生产签名，不用于商店发布。密钥在工作区外，不能提交。
不同构建环境生成的测试证书可能不同；更新旧包需要相同签名，否则必须卸载旧包，
卸载会清除其演示会话。不能通过关闭系统签名校验解决冲突。

`android/verify-apk.mjs` 调用已准备 SDK 的 `apksigner`、`aapt`、`zipalign`，
直接检查成品的 v2 签名、测试证书、包名、版本、SDK、启动 Activity、两种 ABI、
非 debuggable 状态、无联网权限、关闭备份及明文网络、内嵌 bundle、DEX 和
Hermes/React Native 动态库，以及 16 KB ZIP 对齐；最后打印路径、大小和校验值。
ZIP 对齐通过不等于 16 KB 页设备运行通过，也不替代实际安装验证。

## 首次交付历史实跑记录

| 命令／检查 | 结果 |
| --- | --- |
| 修改前 `git status --short`、`git log -6 --oneline` 及相关路径历史 | 工作区干净；已读取现有安卓配置、原生入口、邻近测试、R-8 验证记录和批准设计，复用既有 RN Release 打包。 |
| `java -version`、`gradle --version`、`adb version`、`pnpm --version` | 均退出 0，工具可用。没有连接设备或执行安装。 |
| `pnpm --dir apps/mobile install --frozen-lockfile --prefer-offline` | 退出 0，659 个包复用 store，未下载新包，锁文件未变。 |
| `node --test --test-concurrency=2 apps/mobile/android/release.test.mjs`（修改配置前） | 退出 1，新增两项回归均失败：Release 缺测试签名；默认 test 命令未包含已有收件箱测试。 |
| `pnpm --dir apps/mobile test`（修改后） | 退出 0，32 项通过、0 失败、0 跳过；包含登录、收件箱和两项打包回归。 |
| `pnpm --dir apps/mobile type-check` | 退出 0。 |
| `pnpm --dir apps/mobile lint` | 退出 0。 |
| `node --import ./apps/mobile/tests/register.mjs --test --test-concurrency=2 packages/mail-core/tests/delta-sync.test.ts packages/mail-core/tests/optimistic.test.ts` | 退出 0，共享模块原有 5 项测试通过；复用现有加载器，未修改共享包。 |
| `pnpm --dir apps/mobile build --offline`（首轮） | 退出 0，`BUILD SUCCESSFUL in 4m 29s`，67 项任务全部执行。完整 `lintRelease` 已执行，不以跳过的 `lintVitalRelease` 代替。 |
| `pnpm --dir apps/mobile verify:apk`（首轮） | 退出 1，实际 ABI 断言失败：虽然 `reactNativeArchitectures` 声明两种 ABI，成品依赖库仍包含 `armeabi-v7a` 和 `x86`。未放宽成品断言，在 `defaultConfig.ndk.abiFilters` 明确仅打包 `arm64-v8a`、`x86_64` 后重建。 |
| ABI 修复后的移动端检查 | `pnpm --dir apps/mobile test` 再次退出 0（32 通过），`pnpm --dir apps/mobile lint` 再次退出 0；类型代码未改变，沿用前述类型检查通过结果。 |
| `pnpm --dir apps/mobile build --offline`（ABI 修复后） | 退出 0，`BUILD SUCCESSFUL in 1m 7s`，67 项任务（12 执行，55 最新）；`:app:assembleRelease` 和完整 `:app:lintRelease` 通过。 |
| `pnpm --dir apps/mobile verify:apk`（当时成品） | 退出 0，v2 测试签名、非调试模式、包名／版本／SDK／启动入口／实际两种 ABI、内嵌 bundle／DEX／Hermes／RN 库、离线清单和 16 KB ZIP 对齐全部通过。历史包 SHA-256 为 `52236c3e0a49b5ba26e599ffe817c7dd41fb54a328ba5402acf5a630f14aea1c`，不作为当前取包依据。 |

完整 Android Lint 当前报告 **0 errors, 4 warnings**：`DataExtractionRules`、
两处 RN 开发端口 `UnusedResources`、`MissingApplicationIcon`。未禁用检查或
增加基线；应用图标暂使用系统回退显示，正式图标仍是后续事项。
构建另有 SDK 元数据只读、Gradle 9 弃用、旧 Insets API、RN/Hermes 生成代码
全局变量、Node punycode/颜色环境警告，没有隐去这些提示。
合并清单仅有 AndroidX 自身 signature 级动态接收器权限，未包含联网、联系人
或共享存储权限，不能将它描述为完全无权限。

## 手机上安装与离线体验（待验证）

负责人已确认没有手机时继续打包；以下全部保留待验，不能用自动化控制器测试、
构建成功、清单检查或浏览器预览替代真实设备结果。

1. 从本机构建路径复制 APK，先核对 SHA-256，再传到符合范围的手机。
   手机文件管理器打开 APK，只给该文件管理器临时授权“安装未知应用”，
   确认安装 Zmail，完成后关闭该授权。应用不应请求运行时权限。
2. 断开 USB、电脑、Metro 和所有开发服务，开启飞行模式，关闭 Wi-Fi，
   从桌面图标冷启动。应直接显示原生登录页，无网页容器或开发服务连接提示。
3. 输入错误账号／密码，应提示失败、结束提交并可重试；随后使用
   `admin@example.com` / `admin123` 登录，应显示六封内置邮件。
4. 检查全部／未读筛选；滚动后打开邮件，核对发件人、收件人、时间、主题和正文。
   分别用页面返回和 Android 系统返回，检查原筛选及原可见位置；连续往返、快速
   重复点击和旋转屏幕时不新增详情层级、不恢复旧滚动快照。
5. 在系统设置中对 Zmail 执行“强行停止”，重新从桌面打开。
   七天有效期内应免登录，进入全部列表顶部；不承诺跨进程保留阅读位置。
6. 退出后按系统返回、重开、强行停止再重开，均不能恢复已退出邮件页；
   再次用测试账号登录可继续阅读。手机时钟必须正确。
7. 补查 API 24–26、27+、Android 15 的系统栏、刘海、旋转、手势／三键导航、
   深浅色及不同字号与屏幕尺寸。真实存储失败、恢复失败及读取失败的重试路径
   仍需原生设备验证；现有自动化覆盖接口替身及实际控制逻辑。

若系统提示签名不一致，先卸载旧测试包再安装（会清除会话）；提示不兼容时核对
系统 API 与 64 位 ABI，不关闭系统包校验。卸载可完整清除本地演示数据，
不涉及服务器数据、数据库迁移或真实邮箱回滚。

## 未验证范围

- 真机安装、冷启动、断网完整体验、真实 SharedPreferences 持久化、强停重开、
  系统返回、原生滚动与界面显示，均待设备到位；本环境不运行模拟器。
- 没有修改 Web/API/Admin、共享类型、身份或邮件快照。Web 本轮类型、规范与构建
  结果见第四次返工记录；未运行 API/Admin 全量检查或仓库级 `make check`，不声称全仓全绿。
  Web 的既有共享浏览器验收也没有重跑；本任务的签名配置不替代 Web 验收。
- mail-core 独立类型检查未重跑：历史同一步骤待人工决定，不重复请求或绕过；
  移动端类型检查和共享模块 5 项测试已经通过，不将其等同独立类型检查。
- 未执行 Git 提交、推送、上传或下载服务；按约定由节点提交源码。

未启动 Metro、Web 预览或下载服务，构建命令已正常结束；没有故意保留运行中任务。
两次任务私有构建日志在核对并记录结果后删除，APK 与 Android Lint 报告留在
现有忽略的构建目录，供本机取包和复核。
