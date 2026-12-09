# AGENTS.md

Design Token Viewer：浏览、编辑、导出 Xiaomi HyperOS 设计 Token（Figma Variables + Text Style）的 Next.js 应用。UI 为中文，回复用户也用中文。

## 命令

```bash
npm run dev            # 开发服务器 :3000
npm run test           # Vitest（src/**/*.test.ts(x) + scripts/**/*.test.mjs）
npm run lint           # ESLint
npx tsc --noEmit       # 类型检查
npm run test:e2e       # Playwright（需先 npx playwright install）
npm run db:init        # 用 drizzle/0000_*.sql 建表，可重复执行（需 DATABASE_URL）
npm run token:lint     # 检查种子的 Token 命名
```

提交前至少跑 `npm run test` 和 `npm run lint`；改了 TS 再跑 `npx tsc --noEmit`。

## 项目地图

- `src/app/api/*`：Route Handler。所有写操作走 `src/lib/collaboration/service.ts`。
- `src/lib/parsers/`：Figma Native / Variables2CSS 解析，`format-detector.ts` 自动识别格式。
- `src/lib/token-resolver.ts`：别名解析、循环检测、`referencedBy`。
- `src/lib/token-rebuilder.ts`：内部模型 → Figma Native JSON。所有持久化和导出都输出 Native 格式。
- `src/lib/code-generators/`：CSS / Android XML 导出。
- `src/stores/token-store.ts`：前端状态。只持久化 UI 偏好，Token、日志、快照不进 localStorage。
- `src/data/sample-tokens*.json`：种子，只在文档首次创建时灌入。
- `scripts/sync-figma-variables.mjs` + `scripts/lib/`：Figma 同步、规范检查（`token-lint.mjs`）、归档分组规则（`ignored-token-groups.mjs`）。
- `scripts/export-gitlab-csv.mjs`：生成给 GitLab OS5token 的 CSV。

路径别名 `@/*` → `src/*`。

## 代码约定

- 新纯逻辑放 `src/lib/`，同目录写 `*.test.ts`。业务组件放 `src/components/features/`，`src/components/ui/` 只放 shadcn 组件（`npx shadcn@latest add <name>`）。
- 主题色用 oklch，定义在 `globals.css`，引用时写 `var(--x)`，不要写 `hsl(var(--x))`。
- 新增服务端编辑操作：在 `service.ts` 记录对应 `ChangeType` 日志；前端请求带 `revision` 和 `actor`。文档保存和日志在同一个事务里。
- 分组名一律用原始名称显示（`group-label.tsx`），不做大小写或下划线转换，也不要引入第二套“显示名”。
- Token 顺序以 Collection 存储顺序为准；HyperOS 5 的顺序来自 Figma，同步会覆盖应用内排序。
- Semantic Token 顶层分组顺序固定：`bg → fill → stroke → text → mask → margin → padding → gap → radius → text_style`。

## 文档与存储

- 两套文档：显示名 **HyperOS 4 = id `hyperos3`**，**HyperOS 5 = id `hyperos4`**。id、种子文件名、脚本参数沿用旧编号，不要改。
- 请求头 `x-document-id` 选文档，非法值回退 `hyperos4`。新增第三套表只需改 `client.ts` 的 `TOKEN_DOCUMENTS`、`server.ts` 的 `DOCUMENTS`，再放一份种子，不用改库。
- 有 `DATABASE_URL` 时用 PostgreSQL（生产是 Neon）；否则用 git 忽略的 `.data/collaboration-store.json`。不要删除或手改这个文件来“重置”文档，改用导入 API。
- 改种子不会更新已有文档。页面和 `/api/export` 读的是文档的 `currentJson`。

## HyperOS 5 Token 同步（高风险，必须按顺序）

数据源是 Figma 文件 `5gZYD8i6JqBvsaS7yvnO9c` 的本地 Variables 和 Text Style。**默认走 Figma MCP 同步**；DTCG 导出（`scripts/figma-dtcg-to-sample.mjs`）只作备用，它不生成 Text Style；备用路径的 API 导入步骤见 `docs/FIGMA_PRESET_VARIABLES.md`。

用户给的是 DTCG 文件时：先核对 SHA-256，再用 Figma MCP 拉增量，把 Figma 变量和 DTCG 生成的种子逐项比较。一致就只走 MCP，一次写入；不一致先把差异给用户，由用户决定以哪边为准。不要先导入 DTCG 再“补 Text Style”，脚本没有只同步 Text Style 的模式。

步骤：

1. **拉增量（只读）**：`rm -rf /tmp/figma-delta && mkdir /tmp/figma-delta`，`node scripts/sync-figma-variables.mjs plugin --part 0 --out /tmp/figma-export.js`，把文件内容原样交给 `use_figma` 执行，结果原样存为 `part-0.json`；再按返回的 `pages` 生成并执行 `--part 1..N`。
2. **预览**：`npm run token:preview`（DRY_RUN，不写库）。把新增、删除、修改的数量和关键样例给用户，**等用户确认**。
3. **写入**：`npm run token:sync`。它会建快照、写 Neon、回读校验、更新基线 `figma-token/figma-variables.json`，并生成 `exports/HyperOS_Design_Token_YYYYMMDD.csv`。要同时更新种子，在 apply 时加 `--seed`。
4. **验收后才能报告完成**：revision 增加；无悬空别名；Light/Dark 都有值；CSV 已生成。把 CSV 路径、行数、相对上一份 CSV 的增删改告诉用户。CSV 不进 Git，由用户手动放进 GitLab OS5token。

注意事项：

- 拉取过程中 Figma 校验和变了，就说明文件正在被编辑，整批作废，从 part 0 重来。某一页返回的校验和与 part 0 不同、后续页又恢复时，先逐条复算该页条目哈希；全部对得上才可以把该页校验和对齐到 part 0，否则重拉。
- 插件代码约 2.7 万字符，每页调用都要等较长时间，这是正常现象。告诉用户中途别取消，也别编辑 Figma。
- `DATABASE_URL` 不要找用户要：`neon connection-string --project-id silent-credit-67315295`。Node 连 Neon 超时（`ETIMEDOUT` 但 `nc` 能通）时，加 `NODE_OPTIONS=--network-family-autoselection-attempt-timeout=5000`。
- Figma 中改名 = 删除 + 新增：新 id，codeSyntax 重置为 `{ ANDROID: 名称 }`。批量改名时要提醒用户。
- `miuix_legacy/` 是归档分组：不写入种子、文档、数据库和 CSV，但保留在基线里用于对齐校验和。组外 Token 引用它时同步会中止。
- 规范检查：变量名每段都必须是小写 snake_case。Text Style 的末段可以用 Android style 名（`Miuix.Body.Large.Regular.Sp`），分组段仍要求 snake_case。名称问题阻止写入，描述问题只提醒。
- Text Style 行高：默认写 `AUTO`；路径含 `calendar`、`clock`、`dialog` 的保留 Figma 实际行高（像素、变量别名或 `PERCENT`）。名单在 `textStyleUsesActualLineHeight`。

## 安全边界

- 导入 API 没有鉴权；`actor`、`revision`、`x-document-id` 都不是身份校验。公开部署必须在网关层做访问限制。
- 写 Neon 是写生产库：先 DRY_RUN、先得到用户确认，并且依赖自动快照来回滚。不要绕过这两步。
- 提交签名用的是 1Password SSH agent。签名失败时让用户解锁 1Password，不要自行关闭签名。

## 已知限制

- `export-dialog.tsx`：快照请求失败时会保留“快照”标签，却回退成本地代码。修好之前，不能只凭标签判断内容来自快照。
- `PATCH /api/tokens/move-to-group`：没有严格校验 `targetGroup` 类型、目标名称冲突，以及 `tokenIds` 和 `collectionId` 的归属。补齐测试前，不要宣称它已覆盖异常输入。
- 编辑弹窗不支持修改 TYPOGRAPHY 字段。

## 提交与 PR

- 在功能分支上提交，提交信息用中文 Conventional Commit。代码修复和数据同步分开提交。
- 不要提交 `exports/`、`figma-token/<Collection>/*.tokens.json`、`.data/`（都已被 gitignore）。
- 同步类 PR 的描述要写明：Figma 校验和、Neon revision 变化、快照名、CSV 行数和差异。
