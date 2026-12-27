# R-9 自检记录

基线：`c22e8d2`。修改前工作区干净，已读近期提交、原生入口、认证控制器、
离线邮件快照、相邻认证测试、共享邮件类型及批准的原生设计。

## 改动

- `src/mailbox/controller.ts`：只读消费认证后的邮件接口，派生正文摘要；
  管理全部／未读、加载／失败／重试、稳定邮件选择、单层返回和位置快照。
  返回、切换筛选和卸载使旧请求失效，阅读不修改已读状态。
- `src/App.tsx`：原生邮件卡片展示发件人、时间、主题、摘要及文字未读标识；
  列表在详情期间保持挂载并隔离触控及无障碍焦点。页面和系统返回共用
  `mailbox.back()`，布局完成后按 RN 逻辑像素恢复偏移。
- `tests/mailbox/`：状态行为、认证读取集成及入口接线守卫。
  接线守卫是静态检查，不是原生界面运行证据。

## 实跑检查

所有命令从仓库根运行；Node 测试并行上限 2。没有增加依赖或修改锁文件。

| 命令 | 结果 |
| --- | --- |
| `pnpm --dir apps/mobile install --frozen-lockfile --prefer-offline` | 退出 0，659 个依赖全部复用 store。 |
| `pnpm --dir apps/mobile exec node --import ./tests/register.mjs --test --test-concurrency=2 tests/mailbox/controller.test.ts`（实现前） | 退出 1，新控制器模块尚不存在；这是缺失模块红灯，未执行行为断言。 |
| 同上（首次实现后） | 3 通过、1 失败；卸载测试把打开详情时的两次状态发布误计为一次。改为捕获卸载前通知次数，验证卸载后的迟到请求不再通知。 |
| `pnpm --dir apps/mobile exec node --import ./tests/register.mjs --test --test-concurrency=2 tests/auth/session.test.ts tests/auth/native-boundary.test.ts tests/auth/demo.test.ts tests/mailbox/controller.test.ts tests/mailbox/native-wiring.test.ts` | 最终退出 0，29 通过、0 失败，包含全部现有认证测试及新增邮箱测试。 |
| `pnpm --dir apps/mobile type-check` | 退出 0。 |
| `pnpm --dir apps/mobile lint` | 退出 0。 |
| `gradle --project-dir apps/mobile/android --max-workers=2 --no-daemon --offline assembleRelease lintRelease` | 退出 0，`BUILD SUCCESSFUL in 2m 3s`，66 项任务执行。实际完成 JS/Hermes 打包、原生编译、Release APK 和完整 Android Lint。 |
| `node --import ./apps/mobile/tests/register.mjs --test --test-concurrency=2 packages/mail-core/tests/delta-sync.test.ts packages/mail-core/tests/optimistic.test.ts` | 退出 0，5 通过、0 失败。 |
| `git diff --check` | 退出 0。 |

Android Lint 报告为 **0 errors, 4 warnings**：`DataExtractionRules`、两处
`UnusedResources`、`MissingApplicationIcon`，与基线已记录警告相同。
构建另有 RN 生成代码的 Hermes 全局变量警告、旧 Insets API 和 Gradle 弃用提示。
生成文件位于忽略的 `android/app/build/`，APK 未签名，不声称可安装或真机通过。

现有 `package.json` 的 `test` 脚本仅收集 `tests/auth/`；本任务无权修改该文件，
因此以上显式列出五个测试文件的命令才是本次移动端全量检查命令。

## 待验证与边界

- `pnpm --dir apps/mobile exec tsc --noEmit -p ../../packages/mail-core/tsconfig.json`
  尚未执行：授权无人决定，按任务指示不重问、不绕过，已登记仍需补验。
  移动端类型检查不替代该独立配置检查。
- 当前任务不能运行安卓模拟器，也没有可用真机运行入口。手机布局、不同字号、
  真正系统返回、快速连点、详情加载／失败返回、TalkBack 焦点及往返位置误差
  不超过 1 RN 逻辑像素均待真机验证。自动化状态及接线测试不能替代这些检查。
- 没有运行 Web/API/Admin 全量测试、构建、仓库级 `make check` 或 Web 浏览器回归；
  本次未修改这些部署单元或共享源码。未用 Web 预览替代原生验证。
- 未运行签名、安装、离线冷启动验证，最终独立安装包归 R-10。
- 没有执行 `git commit`、`git push`，没有遗留任务命令或预览服务。

## 评审返修：普通重布局不恢复旧快照

基线：`84d1956`，工作区干净，无合并冲突。

- #1：`src/mailbox/controller.ts` 仅在有效返回时产生一次性位置快照，
  `src/App.tsx` 在列表布局时消费；普通重布局不滚动也不重新抢焦点。
  打开另一封邮件或切换筛选时清除尚未消费的恢复请求。
- `controller.test.ts` 覆盖初始布局、详情隐藏期间、返回后的首次恢复及
  后续重布局；页面与系统返回仍由 `native-wiring.test.ts` 检查共用入口。
  这些是状态及静态接线回归，不是旋转屏幕的真机证据。
- #2：认可标准测试入口建议；`package.json` 不在本任务修改范围，保留后续处理。

本轮实跑：

| 命令 | 结果 |
| --- | --- |
| `pnpm --dir apps/mobile install --frozen-lockfile --prefer-offline` | 退出 0，659 个依赖复用 store，未下载。首次回归运行因缺少本地 TypeScript 依赖未执行断言，恢复依赖后继续。 |
| `pnpm --dir apps/mobile exec node --import ./tests/register.mjs --test --test-concurrency=2 tests/mailbox/controller.test.ts`（修复前） | 退出 1，6 通过、1 失败；缺少一次性恢复接口。 |
| `pnpm --dir apps/mobile exec node --import ./tests/register.mjs --test --test-concurrency=2 tests/mailbox/native-wiring.test.ts`（修复前） | 退出 1，1 通过、1 失败；旧 onLayout 无条件恢复，不满足仅返回恢复守卫。 |
| `pnpm --dir apps/mobile exec node --import ./tests/register.mjs --test --test-concurrency=2 tests/auth/session.test.ts tests/auth/native-boundary.test.ts tests/auth/demo.test.ts tests/mailbox/controller.test.ts tests/mailbox/native-wiring.test.ts`（修复后） | 退出 0，30 通过、0 失败，覆盖移动端全部测试。 |
| `pnpm --dir apps/mobile type-check` | 退出 0。 |
| `pnpm --dir apps/mobile lint` | 退出 0。 |
| `gradle --project-dir apps/mobile/android --max-workers=2 --no-daemon --offline assembleRelease lintRelease` | 退出 0，`BUILD SUCCESSFUL in 1m 33s`，66 项任务执行，完成 Release 构建及 Android Lint。 |
| `git diff --check` | 退出 0。 |

构建出现只读 SDK 元数据、RN/Hermes 生成代码、旧 API 和 Gradle 弃用警告，
未导致失败。未进行签名及安装，不把构建通过视为可安装或真机验证通过。

上面的真机验证、mail-core 独立类型检查授权和 R-10 安装包边界仍然适用，
本轮未将旧交付检查冒充为重新执行的结果。
