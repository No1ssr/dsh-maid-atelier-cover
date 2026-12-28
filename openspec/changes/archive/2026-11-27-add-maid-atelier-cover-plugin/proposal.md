# Proposal

## Why

`@smalltailqwq/dsh-client-ui-skin-maid-atelier` 把背景图与左右女仆立绘烧进了包里：换图必须改
`lib/client.js` 常量、`lib/index.js` 白名单和 `assets/runtime/manifest.json` 三处，且每次插件
升级都会被覆盖。用户需要一个装一次就能长期存在的覆盖层：图片放哪里自己定、开关随时切、
升级皮肤不丢配置。

## What Changes

- 新增一个独立 bundle `dsh-maid-atelier-cover`，只在 maid-atelier 皮肤启用时生效，不替换皮肤本身。
- 支持用**任意绝对路径的本地图片**替换对话区背景图（原为宫殿/大堂风格）。
- 支持分别替换左、右两个女仆立绘，以及 Flash 视觉形象（`vision` 槽位，可留空回退到右女仆）。
- 提供两个独立开关：关闭背景图显示、关闭女仆显示，以便与其他背景或立绘类插件共存。
- 提供 Web 表单（侧栏「插件」→ 本插件行 → 配置页）编辑上述路径与开关，保存即生效，无需手改 YAML。
- 图片由本插件自己的同源路由按需读盘返回，替换同一路径下的文件后无需重装插件。

## Capabilities

### New Capabilities

- `maid-atelier-cover`: 覆盖 maid-atelier 皮肤的背景与女仆立绘，含开关、自定义图片路径、配置持久化与生效规则。

### Modified Capabilities

<!-- 无：本次不改动既有 capability 的需求。 -->

## Impact

- 新增包目录 `dsh-maid-atelier-cover/`（bundle patch + host 半 + client 半 + locale/docs/icon）。
- profile `web` 增加两条 Loader 记录：`ui-maid-atelier-cover`（bundle 行）与其 client 半边。
- Host 新增同源路由 `/maid-cover/*`，只按固定 id 读取用户配置的三到四个图片文件，不接受任意路径。
- 依赖 `webServer`（路由）与 `settings`（volatile 配置表单）；缺失时插件不激活而不是抛错。
- 不修改 maid-atelier 包内任何文件；皮肤升级不受影响。
- 安全面：路由只暴露用户自己配置的那几个图片文件，需要文档说明该可见范围。
