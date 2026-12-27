# R-8 检查记录

日期：2026-12-26。基线：`4c7ff0d4be28f8236ec8d59f73e89e4e4ea5ead7`。
本次新增目录：`apps/mobile/`。本记录不代表 R-8 已完成设备验收。

## 已运行

| 检查 | 真实结果 |
| --- | --- |
| `git status --short`、`git log -6 --oneline` | 修改前工作区干净，基线为 `4c7ff0d`；原先没有 `apps/mobile/`。修改后仅该目录未跟踪。 |
| 源码依据 | 读取 Web `mock-identity.ts`、`demo-inbox.ts`、邻近身份测试、七天会话配置，以及共享 `transport.ts`，未改这些文件。读取 R-8 批准需求、设计和拆分。 |
| `node --version`、`pnpm --version` | 分别为 v22.22.1、10.34.5。 |
| `pnpm --dir apps/mobile install --prefer-offline` | 成功，为新工程生成独立锁文件；后续补齐显式 RN 插件/codegen 及实际打包缺失的 Babel runtime，安装成功。安装器提示旧 ESLint 和 RN 间接依赖弃用警告。 |
| `pnpm --dir apps/mobile install --frozen-lockfile --prefer-offline` | 最终冻结锁文件安装成功，退出码 0，`Lockfile is up to date`。 |
| `pnpm --dir apps/mobile test`（实现前） | 首次因 Node 未编入 TypeScript 支持失败；改用项目 TypeScript 加载器并装好依赖后，因控制器和快照模块尚不存在失败。原生边界测试增加后，16 项通过、2 项因原生入口/清单尚不存在失败。不是已有行为缺陷的断言红灯。 |
| `pnpm --dir apps/mobile test`（实现后） | 18 项通过、0 失败。并行上限为 2。 |
| `pnpm --dir apps/mobile type-check` | 首次发现测试 Node URL 与 RN URL 类型冲突；显式使用 `node:url` 修正后退出码 0。 |
| `pnpm --dir apps/mobile lint` | 首次发现 Metro 配置的 require 写法；改为动态 import 后退出码 0。 |
| `pnpm --dir apps/mobile bundle` | 首次缺少直接依赖 `@babel/runtime`，失败；补依赖后退出码 0，实际输出 `Done writing bundle output`。有 Node punycode 与颜色环境警告。 |
| `pnpm --dir apps/mobile exec react-native config` | 退出码 0，识别 `com.zmail.mobile`、`.MainActivity` 和 android 工程，自动链接依赖为空。 |

自动化用例调用 App 实际使用的控制器、存储适配接口和离线数据适配器，
覆盖未登录门禁、错误/空凭据重试、七天边界、损坏/异版/外来/未来会话、
存储读写与清除失败、重复提交、重复退出、退出与保存/恢复竞争、
退出后的迟到读取、重建控制器恢复及退出后重建、重新登录阅读。
原生入口与清单测试只提供静态边界检查，不是原生 UI 或 SharedPreferences 实跑。

## 未完成、未验证

- `java -version`、`adb version` 最初均返回 not found。常规系统软件源和
  `/etc/os-release` 也不可用。负责人已允许仅在任务私有临时目录配置工具。
- 官方 JDK 17.0.2、Android command-line tools、Gradle 8.10.2 压缩包下载成功。
  系统没有 unzip。用任务 JDK 的 jar 解压 Android ZIP 的命令仍待人工决定，
  本次没有重试或改用其他方式执行。工具未进入源码。
- SDK 平台、Build Tools、NDK、adb、模拟器及系统镜像尚未配置完成。
  `ls -l /dev/kvm` 的历史待处理步骤没有重问，硬件加速能力未验证。
- 因上述工具链阻塞，未运行 Gradle 安卓编译、Android Lint、APK 构建、安装、
  真机/模拟器 UI 检查、真实私有存储持久化、强制停止重开、系统返回和断网流程。
  没有可交付 APK、包校验值或设备截图。JS bundle 成功不等于 APK 构建通过。
- 独立 mail-core 类型检查命令仍待人工决定，未重试；不报告为通过。
  共享模块测试在中断前启动过，但本轮没有取到可核实的最终结果，也不报告为通过。
- 未运行仓库级 `make check` 或 Web/API/Admin 全量测试、构建及 Web 浏览器回归。
  本任务只新增独立移动工程，不改这些模块；不能据此声称全仓全绿。
- 没有启动浏览器预览：本任务是原生 Android 应用，Web 预览不能替代原生验收。

## 工具链就绪后必须补跑

1. 完成原生编译、Android Lint 和带测试签名的离线 APK，检查合并清单无联网权限。
2. 安装并断开网络和 Metro；未登录时不能读邮件，错误账号和密码提示失败并能重试。
3. 用 `admin@example.com` / `admin123` 登录，打开六封测试邮件中的一封。
4. 对 `com.zmail.mobile` 强制停止进程并再次启动；有效会话直接进入测试收件箱。
5. 从详情退出，返回登录页；按系统返回、重新打开、再次强制停止重开，均不恢复邮件页。
6. 重新登录后继续读对应测试邮件；补测过期、损坏和原生存储失败的反馈及重试。

R-9 继续实现未读筛选和原位返回；R-10 负责最终测试签名与独立安装包交付。
本次没有执行 git commit、git push，不改上游，不向旧分支交付。

## 评审返工记录（2026-12-26）

本轮从 `ab935f6` 继续，修改前 `git status --short` 为空，无合并冲突。
只修改 `apps/mobile/`，不改会话接口、测试数据或依赖。

- #1：`MainActivity.java` 在共同原生内容容器应用系统栏及刘海 Insets。
  API 30+ 显式使用全面屏布局及 `systemBars() | displayCutout()`，旧版使用
  平台系统窗口 Insets；每次分发直接替换四边 padding，避免旋转累计。
  `App.tsx` 移除安卓不生效的 RN `SafeAreaView`，三个页面共用原生边界。
- #2：邮件时间及已读状态复用 `styles.body`，显式文字色 `#243b53`
  与页面白底搭配，不再继承 DayNight 的默认文字颜色。
- `tests/auth/native-boundary.test.ts` 增加两项静态回归检查。
  首次运行因缺少 TypeScript 依赖失败；冻结安装后，修改实现前
  18 项通过、两项新增断言失败。实现后首次运行 19 项通过，剩余失败
  是测试误用根容器局部变量名，修正为实际的 `content` 后 20 项全部通过。
  这些是源码边界检查，不是 Android 原生 UI 运行证据。

本轮实跑：

| 命令 | 结果 |
| --- | --- |
| `pnpm --dir apps/mobile install --frozen-lockfile --prefer-offline` | 退出码 0，全部依赖复用现有 store，锁文件未变。 |
| `pnpm --dir apps/mobile test` | 最终退出码 0，20 通过、0 失败，并行上限 2。 |
| `pnpm --dir apps/mobile type-check` | 退出码 0。 |
| `pnpm --dir apps/mobile lint` | 退出码 0。 |
| `pnpm --dir apps/mobile bundle` | 退出码 0，`Done writing bundle output`；有 punycode 和颜色环境警告，不代表 APK 构建成功。 |
| `pnpm --dir apps/mobile build` | 退出码 1，`gradle: not found`，未完成原生编译。 |
| `ls -l /dev/kvm` | 退出码 2，设备不存在，未验证模拟器可运行。 |
| `git diff --check` | 退出码 0。 |

Android SDK 解压及 mail-core 独立类型检查仍待原有人工决定，本轮未重试。
Android 15 三个页面的系统栏、刘海屏/旋转、手势/三键导航，以及深浅色
模式可读性均待设备验证；同时保留前述真实持久化、强停重开、系统返回和
离线 APK 验收缺口。原生工具链未就绪，不声称 K-3 全部检查通过。
本轮未运行 Web/API/Admin 或仓库全量检查；没有用浏览器预览代替原生验证。

## 检查补跑（评审 #3，2026-12-26）

从 `1f7d3d1` 继续，修改前与两次权限等待中断后的 `git status --short`
均为空，无合并冲突。本轮只更新本记录，没有修改实现、测试、依赖或锁文件，
也没有新增行为需要红绿测试。以下为本轮实跑，补足前两轮未取得的结果；
上文“本轮”均指相应历史交付，不代表此次补跑。

| 检查 | 本轮真实结果 |
| --- | --- |
| `pnpm --dir apps/mobile install --frozen-lockfile --prefer-offline` | 退出码 0，659 个包复用现有 store，锁文件未变。 |
| `pnpm --dir apps/mobile test` | 退出码 0，20 通过、0 失败，测试并行上限 2。 |
| `pnpm --dir apps/mobile type-check` | 退出码 0。 |
| `pnpm --dir apps/mobile lint` | 退出码 0。 |
| `pnpm --dir apps/mobile bundle` | 退出码 0，`Done writing bundle output`；有 punycode、颜色环境警告。 |
| `pnpm --dir apps/mobile build` | 退出码 1，`gradle: not found`；原生构建仍未通过。 |
| `pnpm --dir packages/mail-core test` | 退出码 1，两份测试均在加载 `.ts` 时出现 `ERR_UNKNOWN_FILE_EXTENSION`，未执行测试断言。 |
| `node --import ./apps/mobile/tests/register.mjs --test --test-concurrency=2 packages/mail-core/tests/delta-sync.test.ts packages/mail-core/tests/optimistic.test.ts` | 退出码 0，原有两份文件的 5 项测试全部通过。复用移动工程现有 TypeScript 加载器，没有改写或跳过共享测试。 |
| `pnpm --dir packages/mail-core type-check` | 退出码 1，`tsc: not found`；共享包未声明自己的编译器依赖。没有为运行检查而更改共享包。 |
| `pnpm --dir web install --frozen-lockfile --prefer-offline` | 退出码 0，锁文件未变。 |
| `pnpm --dir web exec vitest run --maxWorkers=2` | 退出码 0，208 个文件、2099 项用例全部通过，包含 `inbox-mobile-navigation.test.tsx` 和共享身份、演示数据测试。运行中仍有 `ECONNREFUSED 127.0.0.1:3000`、`example.com` DNS/fetch 错误日志，未产生失败用例，不隐去这些输出。 |
| `pnpm --dir web type-check` | 退出码 0；这不替代 mail-core 独立配置的类型检查。 |
| `pnpm --dir web lint` | 退出码 0，0 错误、6 个既有未使用变量警告；i18n 和主题对比度守卫通过。注册项守卫因没有 `registry/plugins` 按原脚本跳过。另有 Browserslist 数据过期提示，未更新依赖。 |
| `pnpm --dir web build` | 退出码 0，生产编译、TypeScript、静态页面生成、代理清单和路由体积预算守卫全部通过。使用原配置，页面生成报告 27 个 worker；未改 Web 配置。 |

### 共享浏览器回归准备与剩余阻塞

为了运行原有 `web/e2e/inbox-mobile.e2e.ts`，已在任务私有临时目录
初始化 PostgreSQL，创建隔离的 `zmail_r8` 数据库。既有 API 的普通 Go
构建先因 `gcc` 无法执行 `cc1` 失败；随后沿用历史回归的 `CGO_ENABLED=0`
方式执行 `go -C api build -p 2 -o /tmp/zmail-r8-regression.VW6y7X/fastbuild ./cmd/fastbuild`
成功。隔离库的 `fastbuild migrate`（98 项迁移）和 `fastbuild seed` 成功，
日志邮件提供方的回环 API 成功启动。没有使用真实邮箱或业务数据，
没有调用发信接口；这些准备动作不是浏览器测试通过的证据。

带 `NEXT_PUBLIC_OPTIONAL_FEATURES=organization,permission,mailbox`、
`API_ADAPTER_ENABLED=true`、本地 `API_UPSTREAM_URL` 的 Web 启动命令
进入待人工决定状态，未执行，不再请求或重试。尚未完成带两组邮箱和足够
滚动长度邮件的合成夹具，未运行 Playwright；因此六个宽度、页面返回、
浏览器返回、连点以及桌面基线对照均不能列为本轮通过。
临时 API 和 PostgreSQL 在结束前停止，不保留后台任务。

`pnpm --dir web exec tsc --noEmit -p ../packages/mail-core/tsconfig.json`
同样待人工决定，未执行，不再请求或重试。它与原有移动工程编译器调用
步骤均仍待完成；Android SDK 解压的历史步骤也保持待完成。
未绕过这些等待，不报告共享独立类型检查、Android Lint、APK、设备安装、
真实持久化、强停重开、退出后系统返回或离线原生 UI 验证通过。

本轮未运行 API/Admin 全量或仓库级 `make check`；这些单元未修改。
评审 #3 所指出的 mail-core 测试最终结果、Web 全量单元回归、类型、规范和
构建证据现已补齐；共享浏览器回归及上述待决定步骤仍阻塞完整 K-3 结论，
不声称 R-8 全部验收完成。没有执行 git commit 或 git push。

## 原生构建与 Android Lint 补验（2026-12-27，评审 #3）

从 `7fbcca6` 继续，修改前工作树干净，无合并冲突。本轮仅修改移动端
主题资源、对应回归测试及移动端说明文档，没有修改依赖或锁文件。
本节替代前文关于工具链缺失、原生构建和 Android Lint 未完成的历史状态；
设备和共享浏览器检查的缺口仍保留，不据此声称全部验收完成。

平台已提供 PATH 上的 JDK 17.0.21.1、Gradle 8.14.3、adb 和设置好
`ANDROID_HOME` 的只读 SDK。未自行下载或安装工具链，未修改 HOME/PATH。

| 命令或检查 | 本次真实结果 |
| --- | --- |
| `pnpm --dir apps/mobile install --frozen-lockfile --prefer-offline` | 退出 0，659 个包复用 store，锁文件未变。 |
| `gradle --project-dir apps/mobile/android --max-workers=2 --no-daemon assembleRelease lintRelease`（修复前） | 首先分别因 Google Maven、Sonatype 和 Maven Central 重定向的 RN Release AAR 下载超时退出 1。确认公开地址可达、完成域名授权后继续；没有绕过待决定连接。依赖就绪后应用 Java 编译成功，但 Android Lint 以 `NewApi` 错误退出 1：默认主题的 `windowLightNavigationBar` 要求 API 27，项目最低为 API 24。 |
| `pnpm --dir apps/mobile test`（主题修复前） | 新增资源兼容性回归后退出 1：20 通过、1 失败，明确命中默认主题含 API 27 属性；不是依赖加载失败。 |
| 主题修复 | `values/styles.xml` 提供基础主题及深色导航栏背景，API 24–26 使用浅色系统图标；`values-v27/styles.xml` 才启用白底和深色导航栏图标。保留 API 24 支持，没有屏蔽 Lint 或增加基线。 |
| `pnpm --dir apps/mobile test`（修复后） | 退出 0，21 通过、0 失败，并行上限 2。包含登录、恢复、退出、迟到回调、离线快照及原生边界回归。 |
| `pnpm --dir apps/mobile type-check` | 修复后退出 0。 |
| `pnpm --dir apps/mobile lint` | 修复后退出 0。 |
| `pnpm --dir apps/mobile bundle` | 主题修改前退出 0，实际 Android JS 入口打包成功；有 punycode 和颜色环境警告。主题修改后的原生构建也重新执行并通过 `createBundleReleaseJsAndAssets`。 |
| `gradle --project-dir apps/mobile/android --max-workers=2 --no-daemon assembleRelease lintRelease`（修复后） | 退出 0，`BUILD SUCCESSFUL in 46s`，66 项任务（24 执行、42 最新）。`:app:assembleRelease`、`:app:lintAnalyzeRelease`、`:app:lintReportRelease`、`:app:lintRelease` 均完成。完整 Lint 为 **0 errors, 4 warnings**，不是仅运行被跳过的 `lintVitalRelease`。 |
| 合并清单 | 读取 `android/app/build/intermediates/merged_manifests/release/processReleaseManifest/AndroidManifest.xml`：没有 `INTERNET` 权限，`allowBackup=false`、`usesCleartextTraffic=false`。AndroidX 增加了应用自己的 signature 级动态接收器权限，因此不把合并清单描述成完全无权限。 |

成功构建仍有警告：SDK 元数据只读、Gradle 9 兼容性弃用、原生旧 Insets
API、Hermes 对 RN 生成代码中全局变量的提示。完整 Android Lint 的四个警告
为 `DataExtractionRules`、两处 RN 开发端口 `UnusedResources` 和
`MissingApplicationIcon`；未关闭这些检查。图标和最终安装包由 R-10 接续。

本次生成 `android/app/build/outputs/apk/release/app-release-unsigned.apk`，
版本 `0.1.0` / versionCode `1`，SHA-256：
`72f3f4ebaf00032f267651a1e2194ef30fbe2fe9342befd6930afe2cb47730da`。
这是忽略目录内的**未签名构建产物**，没有提交，也不称为可安装包或设备验证。

本轮变更仅涉及原生主题及其静态回归，移动端全量测试、类型检查、规范和
原生构建均通过；没有修改 Web/API/Admin 或共享包，也没有重复此前成功的
Web 全量检查。历史共享浏览器回归、mail-core 独立类型检查仍未完成。
没有运行仓库级 `make check`，不报告全仓全绿。

当前任务环境不能运行模拟器，仍需真机验证安装、原生 UI、API 24–26 与
27+ 导航栏、Android 15 Insets、真实 SharedPreferences、强停重开、退出后
系统返回和断网流程。自动化控制器重建不替代进程重启验证。本轮没有启动
Web 预览代替原生检查，没有提交或推送，也没有遗留运行进程。
