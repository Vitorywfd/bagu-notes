# 调试与问题修复记录

## 2026-12-23：P0 稳定性、数据安全与离线能力集中修复

### 1. 问题清单与根因分析

1. **刷题页「仅看收藏」被自动关闭、答案被自动折叠**
   - **现象与触发条件**：在刷题页勾选「仅看收藏」切换题目，或在切题后点击展开答案时，页面会自动取消「仅看收藏」并折叠答案。
   - **排查与根因**：`src/components/QuizView.tsx` 监听了 `props.resumeQuestionId` 变化，只要 `appliedResumeQuestionId !== props.resumeQuestionId` 就会重置 `favoriteOnly: false` 与 `answerOpen: false`。而每次切题都会调用 `onRecordView` 更新 `bank.progress`，导致 `App.tsx` 计算出的 `latestProgressQuestionId`（即 `resumeQuestionId`）实时变化，反复触发“云端进度恢复”逻辑。
   - **修复方案**：将恢复状态改为单次结算标记 `resumeSettled`，仅在初始题库加载完成时执行一次云端进度恢复；若本地位置已与云端一致则保留 `favoriteOnly` 与 `answerOpen`，后续浏览更新 `resumeQuestionId` 不再接管用户当前视图。

2. **管理页删除章节/题目缺少二次确认**
   - **现象与触发条件**：点击管理页章节或题目右侧删除图标，直接触发删除。数据库 `001_initial_schema.sql` 配置了 `on delete cascade`，移动端误触会连带永久删除整章下所有题目、收藏与进度。
   - **修复方案**：在 `src/components/ManageView.tsx` 中新增模态确认弹窗（支持 `Esc` 和遮罩取消），删除章节时明确展示受影响的题目数量，确认后才执行删除，并同步清理正在编辑的章节/题目表单状态；在 `src/styles.css` 中补充弹窗与 `.danger-btn` 样式。

3. **管理页“编辑章节”与“新建章节”共用输入框状态**
   - **现象与触发条件**：点击已有章节的编辑按钮后，顶部「新章节名称」输入框同步被填充并随编辑内容变动，且没有取消编辑入口。
   - **根因**：新建输入框和行内编辑输入框共享了同一个 `chapterTitle` state。
   - **修复方案**：拆分为 `newChapterTitle` 与 `editingChapterTitle` 两个独立状态，新增「取消编辑」按钮和空输入禁用校验，并为章节输入框补充 `aria-label`。

4. **公共题库“加入我的题库”会覆盖已有章节排序**
   - **现象与触发条件**：用户个人题库已有同名章节（如排在第 1 位的 `1. C语言篇`）时，从公共题库加入该章节题目后，原有章节 `sort_order` 会被改写为末尾。
   - **根因**：`src/hooks/useQuestionBank.ts` 中 `addPublicQuestionToMine` 对 `chapters` 执行了 `upsert(..., { onConflict: "user_id,title" })` 并传入 `sort_order: state.chapters.length + 1`。
   - **修复方案**：先在本地状态与数据库按 `(user_id, title)` 查询已有章节；存在时直接复用不修改 `sort_order`，不存在时再按 `max(sort_order) + 1` 执行 `insert`；题目序号同步改为已有题保持原序、新题按章内 `max(sort_order) + 1` 追加。

5. **登录恢复时 `getUser()` 网络异常导致页面永久挂起**
   - **现象与触发条件**：应用启动时若网络断开或代理超时，页面卡死在「正在恢复登录状态...」。
   - **根因**：`src/hooks/useAuth.ts` 中 `supabase.auth.getUser().then(...)` 未处理 Promise rejection，也未使用 `.finally()` 收尾。
   - **修复方案**：补充 `.catch()` 降级读取本地 `supabase.auth.getSession()`，并用 `.finally()` 保证 `loading` 必会置为 `false`。

6. **PWA Service Worker 离线访问白屏与图标配置缺失**
   - **现象与触发条件**：离线重新打开已添加到主屏幕的 PWA 时，虽然命中了 `/` 缓存，但 Vite 打包产物 `/assets/index-*.js`、`.css` 未被缓存，导致页面白屏。
   - **根因**：`public/sw.js` 仅预缓存了 `["/", "/manifest.webmanifest", "/icon.svg"]`，`fetch` 拦截器在网络成功时未将响应写入 Cache。
   - **修复方案**：将缓存版本升级为 `bagu-notes-v3`，对 `/assets/` 下带内容哈希的构建产物采用 Cache-First 并运行时写入缓存，对同源页面导航及其他静态资源采用 Network-First 并同步更新缓存，同时跳过 `/api/` 与跨域请求；在 `index.html` 补充 `icon`、`apple-touch-icon` 和移动端 PWA meta 标签。

---

### 2. 验证过程与测试中遇到的问题

- **测试中发现的定位问题**：新增 `ManageView` 章节独立编辑测试时，`screen.getByDisplayValue("1. C语言篇")` 同时命中了章节行 `<input>` 和题目表单中的 `<select>` 默认选中项，导致测试报错 `Found multiple elements with the display value`。
- **处理方式**：为章节列表 `<input>` 增加语义化属性 `aria-label={\`章节名称 ${chapter.title}\`}`，测试改用 `screen.getByLabelText("章节名称 1. C语言篇")` 精确断言，同时改善无障碍体验。
- **验证命令与结果**：
  - `npm test`：16 个测试文件、42 个用例全部通过（新增 7 个针对 P0 修复的回归用例，覆盖 `QuizView`、`ManageView`、`useAuth`、`useQuestionBank`）。
  - `npm run build`：`tsc -b && vite build` 零错误通过，产物正常生成。
  - `node --check public/sw.js`：语法校验通过。
  - `npm run deploy:check`：部署前自检通过。

---

### 3. 当前限制与后续可优化项

- 离线 PWA 缓存仅覆盖前端静态资源与页面外壳，云端题库数据的离线只读缓存（如 IndexedDB/localStorage 持久化快照）尚未实现，后续可按需补充。
- 后续仍可按优先级推进 P1/P2 优化项：全局搜索、掌握度分级与乱序刷题、Markdown 表格/列表与 C 指针转义修复、大题库 `.json` 文件上传/下载、拖拽排序批量更新接口优化等。

---

## 2026-12-23：P1 刷题效率与核心功能升级

### 1. 本次实现功能与关键设计

1. **掌握度分级（未学 / 模糊待巩固 / 已掌握）与云端平滑兼容**
   - 新增 SQL 迁移文件 `supabase/migrations/003_study_mastery.sql`，为 `public.study_progress` 表新增可向后兼容的 `mastery` 字段（`unseen | fuzzy | mastered`）。
   - 在 `src/lib/localState.ts`、`src/lib/progress.ts`、`src/hooks/useQuestionBank.ts`、`src/hooks/useDemoQuestionBank.ts`、`src/lib/demoBank.ts` 中接入 `masteryMap` 与 `setMastery`。
   - **兼容策略**：写入 `study_progress.mastery` 前先写入 `localStorage`（`bagu-notes-mastery-v1`）做本地持久化；若远端 Supabase 尚未执行 `003_study_mastery.sql` 导致返回缺列错误（`PGRST204` / `42703`），自动降级仅同步原有 4 列进度，确保功能在迁移前后都不报错、不丢状态；执行该 SQL 后自动开启跨设备云端同步。

2. **增强 Markdown 渲染器与代码块一键复制**
   - 重写 `src/lib/markdown.ts`：
     - 先按行内代码 `` `...` `` 分段保护，再解析 `**粗体**` 和 `~~删除线~~`，彻底修复 C 语言二级指针 `` `int **p` `` 与粗体正则冲突的问题。
     - 新增标题（`#`–`####`）、无序列表、有序列表、引用块、Markdown 表格支持（适配嵌入式八股中高频协议/概念对比表）。
     - 代码块输出语言标签与「复制」按钮，保持原有 `<pre class="answer-code"><code>` 结构兼容旧测试。
   - 新增 `src/components/AnswerContent.tsx` 统一承载答案渲染与代码块一键复制（含剪贴板失败兜底提示），并在 `QuizView.tsx`、`PublicBankView.tsx` 中复用。

3. **刷题页核心体验升级（`src/components/QuizView.tsx`、`src/App.tsx`）**
   - **全局关键词搜索**：支持跨全库搜索题干和答案关键词，实时展示命中数量、所属章节和掌握度标签，点击直接跳转到对应题目。
   - **筛选与乱序刷题**：顶部统计栏升级为「已刷 / 已掌握 / 待巩固 / 收藏」四项；支持「全部 / 未掌握 / 待巩固」掌握度筛选、「乱序模式 + 重新洗牌」以及原有「仅看收藏」。
   - **交互提效**：新增「点击查看/收起答案」视觉提示条、卡片右上角「编辑当前题目」直达按钮、PC 键盘快捷键（`Space` 展开/收起答案、`←`/`→` 切题、`F` 收藏），以及手机端横向滑动切题手势（自动避开代码块和表格横向滚动区）。

4. **大题库 `.json` 文件导入导出（`src/components/ImportExportView.tsx`）**
   - 新增本地 `.json` 文件上传导入（导入完成显示章节和题目数）与一键下载 `.json` 备份文件（按日期命名 `bagu-notes-YYYY-MM-DD.json`）。
   - 为导入流程增加 `importing` 防重复点击状态，为剪贴板复制增加 `try/catch` 错误提示兜底。

### 2. 验证过程与结果

- **测试目标**：验证掌握度筛选/标记、缺列降级、全库搜索跳转、快捷键、Markdown C 指针转义与表格渲染、JSON 文件导入/下载与剪贴板失败兜底。
- **执行命令与实际结果**：
  - `npm test`：17 个测试文件、49 个用例全部通过（本次新增 7 个 P1 专项测试，覆盖 `markdown.test.ts`、`QuizView.test.tsx`、`ImportExportView.test.tsx`、`useQuestionBank.test.tsx`）。
  - `npm run build`：`tsc -b && vite build` 零错误完成（产物 `dist/assets/index-*.js` 约 511 kB，gzip 151.5 kB）。
  - `npm run deploy:check`：部署前自检通过。

### 3. 注意事项与后续可优化项

- 若希望掌握度（`已掌握 / 待巩固`）在手机与电脑之间云端同步，需在 Supabase SQL Editor 执行一次 `supabase/migrations/003_study_mastery.sql`；未执行前也可在本机正常使用（通过 `localStorage` 保存）。
- `vite build` 提示主包体积略超 500 kB（主要来自 `@supabase/supabase-js` 与 `@dnd-kit`），后续做 P2 优化时可通过 `manualChunks` 拆分依赖或按 Tab 懒加载 `ManageView` 来显著减小首屏体积。

---

## 2026-12-23：P2 性能/架构/安全优化与 P3 体验打磨

### 1. P2 优化清单（性能、架构与安全）

1. **拖拽排序单请求批量原子更新（消除 N 次写放大）**
   - `src/hooks/useQuestionBank.ts`：`reorderChapters` 和 `reorderQuestions` 改为先与原列表做 diff，仅提取 `sort_order`（或章节 `title`）实际发生变化的记录，通过单次 `POST /rest/v1/{table}?on_conflict=id` + `Prefer: resolution=merge-duplicates` 原子提交，将单次拖拽可能产生的数十个并发 `PATCH` 合并为 1 个请求。
2. **公共题库按需懒加载 + 增量本地状态更新**
   - `src/hooks/useQuestionBank.ts`：首屏 `refresh()` 不再顺带全量拉取 `public_questions`，改为提供 `loadPublicQuestions()`、`publicLoading`、`publicLoaded`，仅在用户切到「公共题库」Tab 时按需拉取；`createChapter`、`updateChapter`、`deleteChapter`、`deleteQuestion`、`publishQuestion`、`deletePublicQuestion` 改为增量更新本地 state，避免频繁重拉全库。
   - `src/components/PublicBankView.tsx`：新增搜索框、按章节筛选、分页加载（每页 20 条 + 加载更多）、「已加入」状态标签，以及发布/加入/删除防重复点击状态。
3. **统一 502 直连降级与代理安全加固**
   - `src/lib/supabaseRest.ts`：补充与 `supabase.ts`、`authApi.ts` 一致的生产环境 502 `fetch failed` 直连重试降级逻辑。
   - `api/supabase.js`：使用 `new URL()` 标准化解析路径并校验前缀、拦截 `..` / `%2e%2e` 路径穿越与协议相对路径（`//...`）；禁止透传 `cookie` 请求头；502 错误响应去除 `target` 后端地址与原始内部堆栈暴露。
4. **前端构建分包与按 Tab 懒加载**
   - `src/App.tsx` 与 `vite.config.ts`：使用 `React.lazy` + `Suspense` 按需加载 `ManageView`、`PublicBankView`、`ImportExportView`，并拆分 `react-vendor`、`supabase`、`dnd-kit`、`icons` 等 chunk，主业务入口包从 `510.98 kB` 降至 `52.24 kB`（gzip `17.26 kB`），消除 Vite 超 500 kB 警告。

### 2. P3 体验打磨清单

1. **登录与注册页优化（`src/components/AuthGate.tsx`）**：改为语义化 `<form onSubmit>` 支持回车与手机键盘“前往”提交；新增密码显隐切换；注册模式增加「确认密码」一致性校验与不绑定真实邮箱的密码保管提醒。
2. **暗黑模式与页头信息（`src/lib/theme.ts`、`src/App.tsx`、`src/styles.css`）**：支持浅色/深色主题切换（默认跟随系统并持久化至 `localStorage`，同步更新 `<meta name="theme-color">`），页头展示当前登录用户名或本地预览状态。
3. **刷题阅读体验（`src/components/QuizView.tsx`、`src/styles.css`）**：移除答案区 `max-height` 内部滚动限制，消除手机端双层滚动冲突；新增本章可视化进度条（百分比 + `progressbar` 语义）与 `:focus-visible` 键盘焦点样式。
4. **管理页体验（`src/components/ManageView.tsx`）**：章节行展示各章题目数徽章；答案编辑区支持「Markdown 预览」实时切换；当前章节题目列表支持关键词筛选（筛选时自动暂停拖拽避免误排序），点击题目编辑时自动平滑滚动到上方编辑区。

### 3. 验证结果

- `npm test`：20 个测试文件、**59/59 用例全部通过**（本次新增 10 个 P2/P3 专项用例，覆盖代理安全、REST 502 降级、公共题库懒加载与筛选、单请求批量排序、登录表单校验、管理页计数/预览/筛选）。
- `npm run build`：`tsc -b && vite build` 零错误、零 chunk 警告完成（2.31s）。
- `node --check api/supabase.js` 与 `node --check public/sw.js`：语法校验通过。
- `npm run deploy:check`：部署前自检通过。

---

## 2026-12-23：面试实战升级（全库跨章、模拟面试、答案分层与标签、v2 备份/Markdown 导入、翻页防抖与安全修复）

### 1. 本次实现功能与改动

1. **全库跨章节刷题 + 模拟面试抽题模式**
   - `src/components/QuizView.tsx`：章节选择器新增「全部章节（全库综合）」选项（`__all__`），收藏、未掌握、待巩固、标签筛选与乱序洗牌均支持跨全库生效，并在全库模式下于卡片头部展示所属章节徽章。
   - 新增 `src/lib/mockInterview.ts` 与 `src/components/MockInterviewPanel.tsx`：支持按范围（全库 / 全库未掌握 / 当前筛选）随机无放回抽取 10/15/20 题，脱稿口述后展开核对并按「没答上来 / 卡壳 / 对答如流」三档自评（自动同步掌握度），结束后输出综合得分、分章节表现与薄弱题列表，支持一键针对薄弱题再测一轮。
2. **答案分层（「30 秒必背骨架」+「面试追问/个人笔记」）与标签系统**
   - 新增 `supabase/migrations/004_question_layers_and_security.sql` 并通过 Supabase MCP 应用到线上项目 `fjmppvnxjuqkonrcgpkb`：为 `questions` 增加 `key_points`、`notes`、`tags`，为 `public_questions` 增加 `key_points`、`tags`（个人 `notes` 保持私密不公开）。
   - 新增 `src/lib/tags.ts`，并在 `ManageView.tsx`（编辑表单 + Markdown 预览）与 `QuizView.tsx`（三层高亮展示 + 卡片内联「速记批注」编辑 + `#标签` 筛选与全库搜索）全链路支持。
3. **v2 完整备份与 Markdown 笔记直接导入**
   - `src/lib/importExport.ts` 与 `src/components/ImportExportView.tsx`：导出 JSON v2 完整包含 `favorited`、`mastery`、`viewed_count`、`key_points`、`notes`、`tags`（同时完全向下兼容 v1 导入）；新增 `parseMarkdownQuestionBank` 支持 `.md` 文件上传与粘贴导入（`## 章节 + ### 题目` 或 `Q:/A:`，自动识别标签/骨架/追问，并严格保护围栏代码块内的 `#include` / `#define` 不被误判为标题）。
   - `src/hooks/useQuestionBank.ts` 与 `src/lib/demoBank.ts`：`importBank` 导入后自动恢复收藏与掌握度/刷题次数。
4. **快速翻页防抖**
   - `src/components/QuizView.tsx`：切题停留满 1.5 秒或主动展开答案/标记掌握度时才上报 `recordView`，快速连按「下一题」跳过时取消定时器，避免写放大与虚增已刷数。
5. **Supabase 安全顾问清理与个人密码策略**
   - 在 `001_initial_schema.sql` 与 `004_question_layers_and_security.sql` 中为 `public.set_updated_at()` 固定 `set search_path = ''`，线上复查 `get_advisors(security)` 确认 `function_search_path_mutable` 警告已清零。
   - `auth_leaked_password_protection` 经查为 Supabase Pro 计划专属；按用户“个人自用、不限制密码复杂度”的明确要求，`AuthGate.tsx` 不做前端弱密码或复杂度拦截。

### 2. 验证结果

- `npm test`：21 个测试文件、**65/65 用例全部通过**（新增 `mockInterview.test.ts`，并扩展 `importExport.test.ts` 与 `QuizView.test.tsx`）。
- `npm run build`：`tsc -b && vite build` 零错误、零体积警告完成（2.03s）。
- `npm run deploy:check`：部署前自检通过。
- Supabase MCP 远程验证：`questions` / `public_questions` 新字段均已生效，`function_search_path_mutable` 警告已消除。
