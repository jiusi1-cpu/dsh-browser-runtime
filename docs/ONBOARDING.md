# 浏览器操作的新手流程走查

目标是让一位刚完成 Harness 首次设置的使用者，凭界面文字把一个自己选中的标签页接给助手，并能区分连接问题与模型问题。走查从公开安装链接开始，结束于用户看见确认结果。

| 走查时遇到的阻力 | 做进 `0.5.0` 的改动 | 验收条件 |
| --- | --- | --- |
| 已装 Harness 插件，仍缺浏览器扩展 | 插件详情内嵌简短指引，安装链接直接通往微软扩展条目 | 用户从插件详情看到扩展安装、演练和授权三步 |
| 只在 Chrome 安装扩展，旧版优先启动 Edge | 识别标准资料目录中已安装的官方扩展，按结果选择浏览器 | 仅 Chrome 有扩展时选 Chrome，双端都有时沿用 Edge，已有明确选择优先 |
| 首次测试把模型可用性、扩展和网页权限混在一起 | `/browser-check` 使用 Harness 的直接命令，结果显示连接到的浏览器以及是否读到演练页 | 连接检查独立于模型请求，浏览器连接错误能直接给到下一步 |
| 等授权时只有一个含糊的超时 | 第一条真实操作获得独立的授权时间，提示连接页标题、目标标签页和 Allow 按钮 | 等候期间只有一次首次连接请求，超时回收连接 |
| 错误的高级配置会挡住工具注册 | 启动时从 MCP 读取工具目录，连接时再读取用户配置 | 配置 JSON 损坏时命令和工具照常出现，检测可报告配置问题 |
| 空白会话完成检测后仍留在欢迎页 | 用 Harness 输入框的原生提示展示命令结果 | 无聊天历史也能看见通过结果或恢复步骤 |
| 检查错误里出现本机目录和网页信息 | 命令结果只报告浏览器、结果和下一步 | 任意非演练页的标题、地址和桥接原始错误都留在连接内 |

指南用界面可见的词串起下一步，把浏览器资料和配对授权码放到进阶设置。缺扩展、授权超时和非演练页各自给出马上能做的下一步。 [NN/g 的错误信息设计原则](https://www.nngroup.com/articles/error-message-guidelines/)

安装依赖 Harness 自带的「添加插件」与详情页文档。连接检测使用原生命令层，供使用者直接发送。浏览器授权使用微软扩展的原有页面。 [Harness 插件管理](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/client/ui-plugin-manager/README.zh.md) · [Harness 直接命令](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/interaction/commands/README.zh.md) · [Playwright 扩展说明](https://github.com/microsoft/playwright/blob/main/packages/extension/README.md)

发布验证覆盖安装、检测结果、典型错误和真实扩展配对。结论来自代码走查和隔离环境验证。真人使用时，可以用首次完成时间、需要人工解释的次数和错误恢复率衡量上手体验。
