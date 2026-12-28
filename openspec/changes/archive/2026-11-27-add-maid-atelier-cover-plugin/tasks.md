# Tasks

## 1. 包骨架与元数据

- [x] 1.1 在插件根目录 `dsh-maid-atelier-cover/` 建立 bundle 骨架：`package.json`（含 `dsh.bundle.patch`、`dsh.client.platform=web`、`exports` 的 `.` / `./client` / `./locale/*.json` / `./icon`、`files` 列表）、`cordis.patch.yml`（插入行 id `maid-atelier-cover`）、空的 `index.js` 与 `client.js`；验证：`node --check` 两个 JS 通过，`node -e "JSON.parse(fs.readFileSync('package.json'))"` 通过
- [x] 1.2 写 `locale/en.json` 与 `locale/zh.json` 的 `meta.title` / `meta.description` / `meta.detail`，以及配置页用到的全部文案键；验证：两份 JSON 可解析，键集合一致（用一条 node 脚本对比键路径并输出差集）
- [x] 1.3 画一个原创 `icon.svg`（≤256 KiB，浅深两色可读）并写 `docs/DETAIL.md` + `docs/preview.svg` 单图说明；验证：`meta.detail` 指向的路径存在，SVG 用浏览器打开无脚本/无 `text` 元素

## 2. Host 半：配置、路由、读盘

- [x] 2.1 定义 `Config`（`showBackground`、`backgroundPath`、`showMaids`、`leftPath`、`rightPath`、`visionPath`，全部 `.volatile()`，空字符串表示不接管），导出 `apply` 与 `inject = ['webServer']`（`settings` 走可选 `ctx.inject`）；验证：启动日志无 Config 校验错误，`cordis_inspect_query` 的 `Config.listConfigs` 能看到该条目的 schema
- [x] 2.2 实现 `/maid-cover` 前缀路由：只接受 `bg|left|right|vision` + 白名单扩展名（png/jpg/jpeg/webp/gif/avif/bmp），按扩展名给出 `Content-Type`，`ETag`（mtime+size）+ `Cache-Control: no-cache`，未声明槽位或文件不存在返回 404，非 GET/HEAD 返回 405；验证：对四个槽位各发一次请求得到 200 与正确类型，对 `../`、未知槽位、`.svg` 各发一次得到 404
- [x] 2.3 加读盘保护：单文件上限 32 MiB、只读常规文件、`stat` 失败按 404 处理、请求中断时取消读流；验证：指向一个目录、一个不存在的路径、一个 >32 MiB 的临时文件，三种情况分别得到 404 / 404 / 413，且进程无未捕获异常
- [x] 2.4 用 `ctx.effect` 注册路由并返回 disposer；`webServer` 缺失时插件不激活而不抛错；验证：停用该 bundle 后 `/maid-cover/bg.png` 返回页面 fallback 而不是我们的响应，重新启用后恢复 200

## 3. Client 半：接管与还原

- [x] 3.1 观察 `document.body` 的 `data-dsh-maid-atelier`：出现才接管，消失则释放；接管时注入一条 `data-maid-cover=<id>` 的样式表；验证：皮肤关闭状态下页面 `body` 上没有本插件样式节点，开启后出现，再关闭后节点被移除
- [x] 3.2 背景覆盖：CSS 覆盖 `[data-skin-chrome=character-stage]` 的 `background-image` 并把 `--maid-palace-art` 置 `none`，`showBackground=false` 时改为不显示任何背景；验证：亮/暗主题各截一次图，舞台的 `background-image` 与计算值符合开关
- [x] 3.3 立绘覆盖：把 `[data-maid-character=left|right|vision]` 的 `src` 换成 `/maid-cover/<槽位>.<ext>` 并记录原值；`showMaids=false` 时隐藏全部三个；释放时恢复原 `src`；验证：三个 `img` 的 `src` 在开关前后符合预期，停用插件后恢复为皮肤原素材哈希
- [x] 3.4 皮肤重渲染兜底：`MutationObserver` 观察舞台子树，对新增 `<img>` 重新打补丁；写入前比对 `src` 防自循环；验证：在页面里删除并重新插入一个 `[data-maid-character=left]`，1 秒内它重新指向本插件地址，且观察器不产生持续循环（连续采样式断言写入次数为常数）
- [x] 3.5 失败回退：某个槽位返回 404 时撤掉该槽位覆盖、回退皮肤原图，且不影响其他槽位；验证：把 `leftPath` 指向不存在的文件，左侧显示皮肤原立绘，背景与右侧仍为自定义
- [x] 3.6 配置订阅：用 `ctx.configForms.get('maid-atelier-cover')` 订阅表单快照，值变化后在不刷新的情况下更新覆盖；验证：配置页改开关并保存后，页面在同一次交互内变化

## 4. 配置页

- [x] 4.1 在 `plugins.row.config` 以键 `<包名>#maid-atelier-cover` 注册配置页，`view==='summary'` 时给一行摘要，`view==='page'` 时渲染表单；验证：插件行出现「配置」入口，打开后标题/图标/面包屑由页面提供、无重复
- [x] 4.2 表单实现两个开关（`role="switch"` + `aria-checked`）与四个路径输入，保存时一次 `mutate` 提交全部字段，失败保留旧值并提示；验证：保存后配置页读回值一致；把某个字段用更高优先级层固定后再改，保存被拒且有提示
- [x] 4.3 路径字段做本地校验（必须为绝对路径、扩展名在白名单内），非法值阻止保存并在字段下给错误文案；验证：填入 `relative/path.jpg` 与 `C:\a.svg` 各一次，保存被阻止且错误文案出现
- [x] 4.4 样式只用 `--dsw-alias-*` token、行高节奏对齐宿主 34px/28px；验证：亮/暗主题各截一次配置页图，无硬编码颜色，390px 宽度下无横向溢出

## 5. 集成验证

- [x] 5.1 安装 bundle（`plugin_manager` `install_bundle`，目标为本机包目录），确认 `application: applied` 且新增行启用；验证：`cordis_inspect_query` 的 `Config.listConfigs` 中该行状态为 `schema` 而非 `absent`
- [x] 5.2 用 headless 浏览器在真实页面验证四组开关组合（默认 / 只换背景 / 只换女仆 / 全关）各截一张图，确认没有残留与破图；验证：四张截图背景与立绘状态与开关一致
- [x] 5.3 验证「关全部 → 与其他背景插件叠加」：临时启用页面上的自定义背景，确认不出现残影或双背景；验证：截图与 DOM 上舞台 `background-image` 为 `none`
- [x] 5.4 验证换文件不重装：把 `backgroundPath` 指向的图片替换成另一张，刷新页面后显示新图；验证：截图内容变化，配置未变
- [x] 5.5 更新 `README.md`：说明四组槽位、支持格式与上限、两个开关的语义、与其他背景插件的共存方式，以及图片通过本机同源路由可被访问这一可见性边界；验证：按 README 步骤从零配置一遍可复现

## Workflow follow-up

- 实现完成后由用户评审，再归档本 change。
- 归档后确认 `openspec/specs/maid-atelier-cover/spec.md` 生成且 Purpose 正确。
