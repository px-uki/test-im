# 手机收件箱往返与桌面既有操作回归证据（R-3）

范围：Web 统一收件箱。手机（小于 1024 CSS 像素）列表与详情单屏切换，桌面既有操作和权限不变。
所有测试只用合成数据和测试替身，不发送邮件。

## 覆盖对应

| 验收点 | 证据 |
|---|---|
| 搜索、筛选、已读计数、单封与会话操作 | `web/src/test/inbox-gmail-actions.test.tsx`、`web/src/test/inbox-mark-unread.test.tsx`、`web/src/test/inbox-ui.test.tsx` |
| 权限（只读邮箱隐藏归档/删除，无 `send` 隐藏发信入口，`e` 在只读邮箱不操作） | `inbox-ui.test.tsx`、`inbox-gmail-actions.test.tsx` |
| 桌面分隔条与既有键盘操作 | `inbox-ui.test.tsx`：`the desktop list divider resizes the list by drag and by keyboard`（Home/End/左右键/Enter、指针拖动、双击复位，断言 `--inbox-list-width` 变化与上下限）；键盘操作见 `inbox keyboard shortcuts` 组 |
| 手机往返：页面返回按钮、浏览器返回、滚动位置、搜索上下文 | `web/src/test/inbox-mobile-navigation.test.tsx`（T-2 已有，本任务只运行） |
| 列表进入详情及返回不调用发信 | `inbox-ui.test.tsx` 新增 `opening a mail and going back never calls send`（同时监视 `mailboxService.send`，并断言替身 `state.send` 的 `mutateAsync`/`mutate` 未被调用，因为该套件已用替身替换 `useSendMailMessage`） |

## 先失败后通过

- 新增的“不调用 send”用例是对既有行为的特征化测试，对当前实现直接通过，无法先红，未人为制造失败。
- 事后对照：把 `inbox-mobile-navigation.test.tsx` 放到 T-1 基线 `dd5ca0c` 的 `web/` 上运行，结果 8 个失败、1 个通过（12 个跳过），说明往返行为由 T-2 带来；当前版本全部通过。这是事后对照，不是改动前的红灯记录。

## 实跑结果（均在 `web/` 下）

| 检查 | 结果 |
|---|---|
| `pnpm exec vitest run src/test/inbox-ui.test.tsx src/test/inbox-gmail-actions.test.tsx src/test/inbox-mark-unread.test.tsx src/test/inbox-mobile-navigation.test.tsx` | 4 文件、165 用例全部通过（当前提交，本次补测后）。历史记录：补测前 157 例（上一次交付），合入新基线后 164 例，均通过 |
| 全量 `pnpm exec vitest run --maxWorkers=2 --testTimeout=20000`（当前提交，本次重跑） | 208 文件、2099 用例全部通过。此前默认 5000ms 超时下曾有 1～3 个 `inbox-mobile-navigation` 用例在全量负载下超时（单独运行均通过） |
| `pnpm type-check`（当前提交，本次重跑） | 通过 |
| `pnpm lint`（当前提交，本次重跑） | 0 错误，6 个既有警告（未使用变量，不在本任务文件内）；i18n、主题对比度守卫通过 |
| `pnpm build`（当前提交，本次重跑） | 通过。首次因拉取 Google Fonts 被拒失败（环境网络），批准后重试一次通过 |

## 真实浏览器实跑（Chromium，生产构建）

环境：沙箱内临时 PostgreSQL、Go API（`CGO_ENABLED=0`）、`next build` 后 `next start`、Playwright Chromium。
合成数据：种子账号 `user@example.com`，一个组织、两个个人邮箱，各通过已签名的入站接口投递 45 封合成邮件；
只用 `MAILBOX_PROVIDER=log` 和 `MAIL_PROVIDER=log`，未使用真实账户，未发真实邮件，未改上游。
生产构建（带 `mailbox` 等功能开关）通过，路由体积预算检查通过，`/console/mailboxes` 为 1,148,875 字节，上限未改。
实跑结束后已停止 Web、API、PostgreSQL 并删除临时目录。

| 项目 | 结果 |
|---|---|
| 项目自带 `e2e/inbox-mobile.e2e.ts`（320/390/768/1023 无页面级横向溢出，1024/1440 桌面行布局，390/768 页面返回与浏览器返回回到滚动位置） | 8 通过，2 跳过（桌面基线截图对比需要基线构建，未做） |
| 手机 390px，起始滚动 700，4 次往返（页面按钮与浏览器返回交替） | 通过：每次回到 700 ±1，首个可见行不变，往返中历史条目仅多 1，返回后地址不含 `open` |
| 起始滚动 500，浏览器前进/后退，连点三次开关 | 通过：位置保持，不跳出邮箱 |
| 搜索 `Synthetic alpha 1` 后进详情再浏览器返回 | 通过：`q`、搜索框内容和 11 行结果保留；换新搜索后列表从顶部显示 |
| 390→1280→390 宽窄切换（详情打开中） | 选中邮件和 `open` 不变，宽屏工具栏出现；窄屏返回列表后偏移为 697（起始 600），见下文观察 2 |
| 桌面 1440：`j`/`k` 键盘移动与回退、悬停星标、分隔条拖动 | 通过：`j`/`k` 移动后回到原行；星标只发出一次 `PUT /api/mailboxes/2/messages/88`（`starred` 翻转，对象正确）；分隔条 x 646→720 |
| 整个过程对 `POST /mailboxes/:id/messages`（发信）的请求数 | 0 |

### 发现的问题与处理

1. **窄屏快速连点同一行，返回会跳出邮箱（已在当前代码修复，浏览器未重测）。** 浏览器实跑时（针对修复前的提交）用 `page.mouse.click` 在同一行连点两次，7 次中 6 次浏览器返回到达 `/console`。
   原因：当时第二次点击改用 `replace`，真实 Next 路由合并导航后丢掉第一次的 `push`。
   当前 `web/src/features/mailbox/components/inbox/use-inbox-mobile-navigation.ts` 的 `openRow` 在 `pushing.current` 为真时直接返回，不再发第二次导航。
   `inbox-mobile-navigation.test.tsx` 已有延迟提交、后一次 replace 会取消 push 的历史替身用例（“sends no second navigation when the same row is double-tapped before the address commits” 等），随该文件的运行通过。
   本次没有重新跑上述浏览器连点复现，所以浏览器侧结论仅为修复前的现象记录，修复后的单元覆盖见上。
2. 观察：宽窄切换后窄屏返回列表偏移为 697，起始为 600（差 97px）。需求只要求此场景选中邮件一致、不被焦点恢复拉动；偏移是否可接受需要负责人判断。
3. 观察：搜索回车后第一次点击结果行没有打开，第二次才打开；宽屏（1280px）同样如此，不是手机专有。

## 未执行项

- 桌面基线截图对比（`E2E_DESKTOP_CAPTURE_DIR`/`E2E_DESKTOP_BASELINE_DIR`）：未做，需要 T-1 之前基线的另一套构建；桌面行布局用例（1024/1440）已通过。
- 全量测试默认 5 秒超时的偶发失败：根因在 T-2 的 `inbox-mobile-navigation.test.tsx`（不在本任务范围内），未修改。
- 浏览器检查中途连续大量登录后，项目自带 e2e 有一次因登录跳转超时失败 2 个，隔离重跑 8 通过，判断为登录限流，不是产品问题。
