# 浏览器操作 · DeepSeek Harness

在 DeepSeek Harness（DSH）里查看网页、点击、填表和切换标签页。插件通过微软的 Playwright Extension 连接用户授权的 Edge 或 Chrome 标签页。适合需要复用浏览器登录状态的网页任务。

## 安装浏览器扩展

在准备交给 Harness 操作的 Edge 或 Chrome 浏览器里打开商店链接，点击获取或添加扩展。Edge 如果提示允许来自其他商店的扩展，按浏览器提示确认，再完成安装。 [打开官方商店并安装 Playwright Extension](https://chromewebstore.google.com/detail/playwright-extension/mmlmfjhmonkocbjadbfplnigmagldckm) · [Microsoft Edge 安装说明](https://support.microsoft.com/en-gb/edge/add-turn-off-or-remove-extensions-in-microsoft-edge)

## 安装 Harness 插件

兼容 DeepSeek Harness `0.2.2-rc.5`。桌面版打开 **插件 → 添加插件**，把下面的安装包链接粘贴到输入框，安装后确认 **浏览器操作** 已启用。 [查看 GitHub Release](https://github.com/jiusi1-cpu/dsh-browser-runtime/releases/tag/v0.4.2)

```text
https://github.com/jiusi1-cpu/dsh-browser-runtime/releases/download/v0.4.2/local-dsh-browser-runtime-0.4.2.tgz
```

如果桌面端无法直接下载，可以打开同一个链接下载 `.tgz`，再在 **添加插件** 中填写该文件的绝对路径。CLI 管理的 profile 可以使用下面的命令，把 `headless` 改成实际的 profile。 [Harness 插件管理说明](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/client/ui-plugin-manager/README.zh.md)

```bash
dsh plugin --profile headless add https://github.com/jiusi1-cpu/dsh-browser-runtime/releases/download/v0.4.2/local-dsh-browser-runtime-0.4.2.tgz
```

## 首次连接和使用

1. 保持已装扩展的浏览器打开。新装默认连接 Edge；使用 Chrome 时请先按下节设置。
2. 在 Harness 新建会话，发送 `请用「浏览器操作」打开 https://example.com，并告诉我页面的主标题。`
3. 首次浏览器请求出现 Playwright 连接页时，选择这项任务可操作的标签页并确认。可以预先在浏览器打开一个单独的标签页供任务使用。看到 `Example Domain` 即完成最小验证。

处理已登录的网站时，在浏览器中自行登录，再授权对应标签页。可以用 `请查看这个页面，整理列表的前三条` 或 `请填好这几个字段，填完后停下` 开始。完整操作和网站经验的用法见 [工作手册](WORKBOOK.md)。

插件在任务完成后断开连接，收起本次连接创建的临时标签页，并保留用户授权的已有标签页。也可以在会话里说 `结束浏览器操作` 提前断开。单个任务选用单独的标签页，更容易核对操作结果。 [Playwright 连接说明](https://playwright.dev/mcp/configuration/browser-extension)

## 选择 Chrome、浏览器配置文件或自动确认

手动确认是默认连接方式。用默认 Edge 时可以直接开始。要使用 Chrome 或指定浏览器配置文件，请在 Harness 的数据目录内创建 `plugin-data/professor-browser/browser-connection.private.json`。Windows 默认位置如下，有自定义 `DSH_HOME` 时使用该目录。

```text
%USERPROFILE%\.dsh\plugin-data\professor-browser\browser-connection.private.json
```

```json
{
  "browser": "chrome",
  "profile": "Default"
}
```

- `browser` 取 `msedge` 或 `chrome`。省略时为 `msedge`。
- `profile` 可省略。需要指定时，在目标浏览器打开 `edge://version` 或 `chrome://version`，取「个人资料路径」末尾的 `Default` 或 `Profile 1` 等目录名。
- 如果希望这个配置文件自动确认连接，可在 Playwright 扩展的 **Manage clients** 页面复制 `PLAYWRIGHT_MCP_EXTENSION_TOKEN`，在上述 JSON 中添加 `"token"` 字段。该值只用于本机连接，保存在私有配置里。移除该字段即可恢复手动确认。 [Playwright 扩展配对说明](https://github.com/microsoft/playwright/blob/main/packages/extension/README.md)

配置修改作用于下一条新连接。自动确认所用的授权码与浏览器配置文件绑定。请不要把授权码复制到 Harness 对话、GitHub 或共享文档。

## 更新、排错与开发

| 情况 | 处理办法 |
| --- | --- |
| 浏览器没有弹出连接页 | 确认扩展安装在实际要连接的浏览器和配置文件，且 Harness 中的「浏览器操作」已启用。 |
| 连接确认后页面仍不可读 | 在普通网页标签页重新连接。浏览器内部设置页和其他扩展页受浏览器限制。 |
| 一步操作报超时 | 先核对目标网页状态。涉及提交的动作按实际结果决定是否重试。 |
| 已安装同名旧版 | 用新 Release 的 `.tgz` 安装链接更新同一包 `@local/dsh-browser-runtime`。同一 profile 只启用一个实例。 |
| 想暂停浏览器访问 | 在 Harness 中停用插件，或在 Playwright 扩展管理页断开连接。 |

源码测试需要 Node.js 22 或更高版本及 pnpm。工具目录测试会启动实际 MCP 子进程来核对注册的工具集合。其他测试使用合成配置，核对连接选择、授权码屏蔽和元素编号。

```bash
pnpm install --frozen-lockfile
pnpm test
pnpm pack
```

项目采用 [MIT 许可证](LICENSE)。浏览器桥接使用微软的 [Playwright MCP](https://github.com/microsoft/playwright-mcp) 和官方商店扩展。
