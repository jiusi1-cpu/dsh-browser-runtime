# 浏览器操作与网站经验

## 什么时候读取

用浏览器处理真实网站任务时，先读取标签或当前页面。插件会在工具结果中提示这个网站最多六条经验的目录；有匹配的任务，用 `mcp__edge__browser_experience` 的 `read` 读取对应 id。没有匹配目录时可用 `list` 和 query 搜索这个网站，不要遍历所有网站。也可以提前提供 url 查询目标网站。

经验分为：搜索查找、表单填写、内容编辑、文件获取、导航管理、其他。同一个网站可以有多个不同任务经验，按完整 origin 隔离；不同子域、端口或 HTTP/HTTPS 不会混用。

## 怎么用

读到经验后，按现在的页面找到按钮或输入框；不要复用以前的元素编号。连续填写优先批量表单工具，依赖动作按顺序执行。动作返回已经包含所需页面信息时，直接继续，无需重复截图或快照。

## 什么时候保存

任务已经成功，并且刚才的浏览器结果能核对完成状态时，调用 `save`：提供 category、简短 title、通用 steps、checks，以及必要的 pitfalls；evidence 是最近浏览器结果里证明完成的一小段原文，仅当次检查，不持久化。

例子：保存“查询课题”，步骤写“在课题搜索框输入本次关键词 → 点击搜索 → 查看结果列表”，检查写“结果列表包含本次课题”。不要把本次关键词、用户表单数据、账号密码或完整网页抄入经验。

同类别、同标题会更新原条目。网站改版导致原方法不适用时，`stale` 标记需要重新验证，按当前页面完成后再更新；用户要删除某条时使用 `delete`。

## 实际边界

- 目录自动提示，详细内容按需加载；成功经验由助手调用 save 总结，不额外起一个模型，也不后台读取全部聊天。
- evidence 核对确实出现在近期结果中，不能代替对任务是否成功的判断；仅加载网页不代表完成任务。
- 经验本地保存，跨聊天、重开软件可复用。关闭插件便不再读取或保存，文件保留供再次启用。
- 历史方法不代表本次已经授权执行操作。页面变化时以当前页面和当前用户任务为准。
- 存储或读取失败只影响经验，不阻断浏览器正常操作。

数据位于原浏览器 dataRoot 下的 `website-experiences/`。每站最多100条、1MiB；一台Host负责该目录写入。原连接授权、登录状态、点击反馈和窗口保留行为不变。

## 稳定与效率（0.4）

- 已有动作返回的信息足够就直接继续。经验目录与工具目录有缓存；网页状态、元素编号、点击结果不缓存，始终使用当前页面。
- 同一插件的多个聊天操作按顺序进入浏览器。队列等待超时表示这一步没有执行；实际动作超时则先核对是否已生效，不能直接重做提交。
- 页面不支持提示层时，插件会暂缓重复尝试提示层，继续执行网页操作。正常页面仍保留常驻指针与移动/点击反馈。
- 连续填表优先一次fill_form；不依赖浏览器的任务直接使用相应文件/检索工具，少绕页面。
- 后续仅业务实现的升级可用开发助手局部更新脚本；当前任务空闲后切换此插件，失败恢复旧实现。变更依赖和固定加载层需另行部署，不承诺所有更新都免重启。

## 进阶设置

首次连接时，插件根据 Edge 和 Chrome 的标准资料目录查找微软扩展。两者都安装时优先 Edge。要固定浏览器或指定资料，在 Harness 数据目录下编辑 `plugin-data/professor-browser/browser-connection.private.json`。Windows 默认位置如下，设置了 `DSH_HOME` 时使用该目录。

```text
%USERPROFILE%\.dsh\plugin-data\professor-browser\browser-connection.private.json
```

例如固定 Chrome 的默认资料。

```json
{
  "browser": "chrome",
  "profile": "Default"
}
```

- `browser` 可填 `msedge`、`chrome` 或 `auto`。`auto` 只填写这一项即可。旧设置文件省略 `browser` 时沿用 Edge。
- `profile` 可省略。要固定一个资料，在目标浏览器打开 `edge://version` 或 `chrome://version`，复制「个人资料路径」的最后一段，例如 `Default` 或 `Profile 2`。
- 在扩展 **Manage clients** 页可以取得本机自动授权码，作为 `token` 保存到这份私有 JSON。此时同时写明 `browser`。授权码绑定浏览器资料。删除 `token` 字段即可恢复手动确认。`/browser-check` 始终通过扩展页面让用户选中标签页。[微软配对指南](https://github.com/microsoft/playwright/blob/main/packages/extension/README.md)

设置会在下一次连接时读取。授权码应只保存在这份本机配置中。

### 命令行安装与开发

将 `web` 换成实际使用的 profile。

```bash
dsh plugin --profile web add https://github.com/jiusi1-cpu/dsh-browser-runtime/releases/download/v0.5.0/local-dsh-browser-runtime-0.5.0.tgz
```

源码开发使用 Node.js 22 或以上版本，以及 pnpm。

```bash
pnpm install --frozen-lockfile
pnpm test
pnpm pack
```
