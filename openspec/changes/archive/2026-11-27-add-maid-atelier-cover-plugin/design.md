# Design

## Context

动机见 `proposal.md`。影响实现的关键现状（已核对运行中的安装）：

- maid-atelier 皮肤由 `lib/index.js`（Host）与 `lib/client.js`（Client）两半组成。Host 半用
  `webServer.register({ kind: 'prefix', path: '/skin-assets/maid-atelier' })` 提供素材，文件名必须是
  内容 sha256，且必须命中打包时生成的允许清单。
- Client 半在 `apply(ctx)` 里把身体属性 `data-dsh-maid-atelier` 打在 `document.body` 上，并：
  - 把对话区背景集中在一个元素上：`[data-skin-chrome=character-stage]`，其 CSS 为
    `background: var(--maid-palace-art) center bottom / cover no-repeat`；
  - 由 `syncBackdrop()` 在 `<body>` 的行内样式上写 `--maid-palace-art`，亮/暗主题各一张图，
    并监听主题属性变化重写；
  - 立绘是舞台内的三个 `<img>`：`[data-maid-character=left|right|vision]`。
- 该皮肤的配置行在当前 profile 里 `Config` 状态为 `absent`，没有可写配置，因此换图只能改包文件。
- Host 侧可用的持久化路径是 `ctx.get('configEditor').edit(entry, ...)`，可编辑面由
  `@deepseek-ai/dsh-settings` 暴露成以 **Loader 条目 id 为命名空间** 的 volatile 表单；
  Client 侧通过 `ctx.configForms.get(entryId)` 读到同一份值。
- Web 插件页提供 `plugins.row.config`（keyed，键为 `<包名>#<行 id>`）供插件渲染自己的配置页，
  owner props 直接给 `form: { state, mutate }`。

## Goals / Non-Goals

**Goals**

- 一个与皮肤完全解耦的覆盖层：皮肤升级、重装都不影响本插件的配置与生效方式。
- 背景与三个立绘槽位都能指向任意本地图片，换图只需替换磁盘文件或改配置。
- 背景/女仆各自可关，关闭背景时连皮肤原背景一起压掉，便于与其他背景插件共存。
- 配置在 Web 表单里编辑，保存即生效（不重启 Harness、不改皮肤包）。

**Non-Goals**

- 不接管皮肤的其他装饰（蕾丝边框、侧栏 Q 版角色、顶栏纹样、favicon）。
- 不做图片裁剪、压缩或格式转换：用到什么就返回什么。
- 不提供「更换整套皮肤」「多套预设切换」这类皮肤管理器能力。
- 不修改 `maid-atelier` 包内任何文件。

## Decisions

### D1. 覆盖方式：只写样式与既有 `<img>` 的 `src`，不自建图层

背景用一条本插件注入的 `<style>` 覆盖 `[data-skin-chrome=character-stage]` 的 `background-image`；
立绘直接把皮肤已渲染的 `<img>` 的 `src` 换成我们的路由地址，并记住原值以便回滚。

- 为什么不走 `body.style.setProperty('--maid-palace-art', ...)`：皮肤的 `syncBackdrop()` 会在主题
  切换时用行内样式重写该变量，行内样式的优先级又高于样式表，覆盖会被反复覆盖掉；改成覆盖
  `background-image` 并把 `--maid-palace-art` 一起置为 `none`，才能稳定压过它。
- 为什么不用 CSS `content: url()` 换图：`content` 在 `<img>` 上会改变替换元素的绘制语义，
  `object-fit` / `object-position`（底部对齐）不一定继续生效，会破坏皮肤的构图。改 `src` 保留全部布局。
- 为什么不自建背景层：用户选了「只覆盖皮肤」，自建图层会与皮肤舞台叠成两层，暗色主题下更容易
  出现残影，且皮肤没启用时还要额外兜底样式。

### D2. 图片由本插件的同源前缀路由提供，槽位固定

`webServer.register({ kind: 'prefix', path: '/maid-cover' })`，只接受四组固定名：
`bg`、`left`、`right`、`vision`（可带扩展名后缀，见 D3）。路由按槽位查配置里的绝对路径，
读盘后按扩展名给出 `Content-Type` 返回。

- 只按槽位映射，不接受请求方提供的路径，因此不存在目录穿越面。
- `Cache-Control: no-cache` + `ETag`（mtime+size）让换文件后刷新即见新图，未变时走 304。
- 上限与格式：单文件 ≤ 32 MiB；只接受 png/jpg/jpeg/webp/gif/avif/bmp。**不接受 SVG**——SVG 是
  可执行文档，虽然 `<img>`/`background-image` 里脚本不执行，但没有必要为了它扩大攻击面。

### D3. 槽位名带扩展名，避免再探测文件类型

客户端拼地址时用配置路径的扩展名（如 `/maid-cover/bg.jpg`），Host 只校验「槽位名 + 白名单扩展名」
这两段，然后用配置里的真实路径读盘。这样 URL 稳定、可缓存，也不需要为判类型多读一次文件头。

### D4. 配置模型：一个 volatile 对象

```ts
Config = {
  showBackground: boolean   // 默认 true
  backgroundPath: string    // 空 = 用皮肤原背景
  showMaids: boolean        // 默认 true
  leftPath: string
  rightPath: string
  visionPath: string        // 空 = 跟随皮肤既有行为
}
```

- 全部字段 `.volatile()`：保存时不重启插件、表单里可即改即见；这也是 `dsh-settings` 唯一会投影成
  Web 表单的字段类型。
- 空字符串代表「不接管该槽位」，而不是「隐藏」。隐藏由两个布尔开关负责——语义分开，
  避免「清空路径就顺手把皮肤原图也弄没了」这类意外。
- 命名空间 = Loader 条目 id（本插件的 patch 行 id 固定为 `maid-atelier-cover`），Client 侧据此
  `ctx.configForms.get('maid-atelier-cover')` 读同一份值。

### D5. 生效与竞态：等皮肤作用域出现，再接管

Client 半在 `apply` 里：

1. 用 `MutationObserver` 观察 `document.body` 的 `data-dsh-maid-atelier` 属性；
2. 属性出现 → 注入样式、订阅配置表单、给三个 `<img>` 打补丁；
3. 属性消失（皮肤关闭）→ 释放全部写入，恢复 `src` 原值。

因为皮肤通常先于本插件挂载，也允许反过来（本插件先装、后开皮肤）。所有写入登记在一个
`ctx.effect` 的 disposer 里，插件卸载、皮肤关闭、配置变化都走同一条恢复路径。

### D6. 配置页用 `plugins.row.config`，不依赖 UI primitives

按插件约定，不 `require` 宿主 Client 包，自写控件并沿用 `--dsw-alias-*` token 与 34px/28px 的
行高节奏；`role="switch"` + `aria-checked` 表示开关，文本走 `ctx.locale`。

## Risks / Trade-offs

- [皮肤内部结构变化导致选择器失效] → 选择器只用皮肤公开的稳定钩子（`data-skin-chrome=character-stage`、
  `data-maid-character`），并在皮肤属性消失时自动释放；失效时最坏结果是「不生效」，不会破版。
- [皮肤重渲染把 `<img>` 换掉，覆盖丢失] → 用 `MutationObserver` 观察舞台子树，对新增的 `<img>`
  重新打补丁；写入前比对当前 `src`，避免与自身写入形成循环。
- [用户配置了无效路径 → 破图] → 路由对该槽位返回 404，客户端在 `img.onerror` / 背景探测失败时撤掉
  该槽位，回退皮肤原图；配置页同时给出字段级错误提示。
- [大图影响首屏] → 单文件上限 32 MiB，且不做转码；文档建议 ≤ 4 MB、横图。用户自担图片成本。
- [关闭背景后皮肤仍可能以其他方式绘制] → 覆盖规则同时压掉 `--maid-palace-art` 与舞台的
  `background-image`，并隐藏皮肤在启动失败页上的左右装饰图，保证「关闭」是真空。
- [更高优先级配置层固定字段] → `mutate` 返回失败，配置页保留旧值并提示，不静默写入。

## Migration Plan

1. 在插件根目录 `dsh-maid-atelier-cover/` 写完整的 bundle（patch、Host 半、Client 半、locale、docs、icon）。
2. `plugin_manager` `install_bundle` 安装本地目录；确认返回的 `application` 与新增行。
3. 在「插件」页打开本插件行配置页，先验证默认状态（不接管、与皮肤原样一致），再逐项验证开关与路径。
4. 回滚：禁用/移除该 bundle 即可，皮肤与 profile 都未被改动。

## Open Questions

- 是否需要「多套图片预设」快速切换：当前用单组路径 + 直接改磁盘文件即可满足；若后续要预设，
  属于新 capability，不阻塞本次实现。
