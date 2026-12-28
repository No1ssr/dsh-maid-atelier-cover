# dsh-maid-atelier-cover

用你自己的本地图片替换 [maid-atelier](https://github.com/Small-tailqwq/dsh-deep-whale)
（深海女仆工坊）皮肤的背景与左右女仆立绘，并可分别关闭背景和立绘，让它们与其他背景类插件共存。

这是一个独立的覆盖层插件，**不改动 maid-atelier 包里的任何文件**，因此皮肤升级或重装都不会影响你的配置。

## 工作方式

- 只在 `maid-atelier` 皮肤启用时生效（页面 `body` 带 `data-dsh-maid-atelier` 时接管；皮肤关闭时自动释放所有写入）。
- 背景覆盖皮肤舞台元素（`[data-skin-chrome=character-stage]`）的 `background-image`，并压掉皮肤自己的 `--maid-palace-art` 变量，因此不会被皮肤的主题切换逻辑改回去。
- 立绘直接替换皮肤已渲染的 `[data-maid-character=left|right|vision]` 图片地址，位置、`object-fit` 与底部对齐沿用皮肤原有布局。

## 四组槽位

| 槽位 | 配置字段 | 说明 |
| --- | --- | --- |
| `bg` | `backgroundPath` | 对话区背景，`cover` 铺满、按底边对齐 |
| `left` | `leftPath` | 左侧立绘 |
| `right` | `rightPath` | 右侧立绘 |
| `vision` | `visionPath` | Flash 视觉槽位；留空则跟随皮肤既有行为 |

**留空 = 不接管该槽位**：皮肤原来的图继续显示。想彻底不显示某层，用下面的开关，而不是清空路径。

## 两个开关

- **显示背景**（`showBackground`，默认开）：关闭后连皮肤原背景也一起隐藏，对话区变得透明，适合让别的背景插件（例如 Wallpaper Engine）接管。
- **显示女仆**（`showMaids`，默认开）：关闭后左、右、视觉三个立绘同时隐藏，背景不受影响。

两个开关互相独立；都关掉后只剩界面本身，不会留下残影。

## 支持的图片

- 格式：`png`、`jpg`、`jpeg`、`webp`、`gif`、`avif`、`bmp`。**不支持 SVG**（可执行文档，没必要为它扩大攻击面）。
- 单个文件上限 **32 MiB**，超出返回 413。
- 必须填**本机绝对路径**，例如 `C:\Pictures\bg.jpg` 或 `/home/me/bg.jpg`。
- 建议横图、≤ 4 MB；插件不做转码，用多大就是多大。

## 怎么配置

1. 侧栏点 **插件**；
2. 在「已安装插件」里找到 **女仆工坊覆盖**，打开它；
3. 点它那条组件行（`maid-atelier-cover`）；
4. 在表单里改开关和路径，点 **保存**。保存即生效，不需要重启 Harness；刷新页面后依然有效。

保存写进 profile 的 `cordis.patch.yml`（`configEditor`），所以重启、升级后都保留。若同一字段已被更高优先级的配置层固定，保存会被拒绝并在表单上提示，不会静默写入。

## 图片怎么被页面读到

页面通过本机的同源路由 `/maid-cover/<槽位>.<扩展名>` 取图：

- 文件名只接受四个槽位名 + 白名单扩展名，**请求方无法指定任意路径**，因此不存在目录穿越；
- 实际读的是配置里那个绝对路径，返回时带 `Cache-Control: no-cache` 与基于 `mtime + size` 的 `ETag`；
- 换掉磁盘上那个文件后刷新页面即可看到新图，配置不用改、插件不用重装。

**可见性边界**：任何能访问这个 DSH Web 端口的人，都能读到你在配置里指定的那几张图片（仅限这四个槽位，不含其他文件）。如果你把 Harness 暴露在局域网上，请知悉这一点。

## 与其他背景插件共存

想让 Wallpaper Engine 之类的插件负责背景：

1. 关闭本插件的 **显示背景**；
2. 需要的话再关闭 **显示女仆**；
3. 刷新页面。

此时本插件把皮肤的背景与立绘都撤干净，另一款插件的背景不会被遮挡。皮肤其余装饰（蕾丝边框、侧栏 Q 版角色、顶栏纹样）仍由 maid-atelier 自己负责，本插件不接管。

## 开发

```sh
node --test tests/route.test.mjs tests/client.test.mjs tests/form.test.mjs
```

- `tests/route.test.mjs`：Host 半的路由行为（内容类型、404/405/413、ETag、304、HEAD、配置热读）。
- `tests/client.test.mjs`：Client 半的接管与还原（作用域、四组槽位、开关、配置热更新、破图回退、重渲染兜底）。
- `tests/form.test.mjs`：配置页（校验拦截保存、一次提交六个字段、被拒时保留草稿、只读态提示）。
- `tests/dom-shim.mjs`：测试用的最小 DOM，不需要浏览器或额外依赖。

## 许可

MIT。
