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
