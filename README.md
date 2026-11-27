# 浏览器操作 · DeepSeek Harness

让 Harness 读取你选中的网页、点击按钮和填写表单。支持 Edge 和 Chrome，可以接着使用你已登录的标签页。

## 三步跑通

先在 Harness 完成首次登录或 API Key 设置，进入会话界面。

1. **装浏览器扩展**。用你平时使用的 Edge 或 Chrome 打开商店，点获取或添加扩展。Edge 提示允许其他商店时，按浏览器提示确认。 [微软 Playwright Extension 安装页](https://chromewebstore.google.com/detail/playwright-extension/mmlmfjhmonkocbjadbfplnigmagldckm)
2. **装 Harness 插件**。打开 **插件 → 添加插件**，粘贴下方地址。安装完成后点 **立即启用**，列表中会出现「浏览器操作」。 [下载安装包](https://github.com/jiusi1-cpu/dsh-browser-runtime/releases/download/v0.5.0/local-dsh-browser-runtime-0.5.0.tgz)

   ```text
   https://github.com/jiusi1-cpu/dsh-browser-runtime/releases/download/v0.5.0/local-dsh-browser-runtime-0.5.0.tgz
   ```

3. **连一次试试**。在装了扩展的浏览器打开演练页，然后在 Harness 的会话输入框单独发送 `/browser-check`。切到浏览器的 **Connect to Playwright** 页，选中 **Example Domain**，点 **Allow**。回到 Harness，输入框附近会提示「连接检查通过」和「已读取演练页」。 [打开演练页](https://example.com/)

连接检查由插件直接执行，消耗零模型额度。模型报错时也可以单独检查浏览器。首次使用指南也在 Harness 的 **插件 → 浏览器操作** 详情页里。

## 第一次交给助手做事

在浏览器打开目标网页，再把下面一句发到 Harness。浏览器弹出连接页时，选中要交给助手操作的标签页。

```text
请用「浏览器操作」读取我授权的标签页，告诉我页面的主标题。
```

也可以说「整理这个页面中的前三条结果」或「把联系人填成王小明，填完先停下」。需要停止时，对助手说「结束浏览器操作」。任务结束时，插件断开连接并尝试关闭任务中新建的标签页。 [完整工作手册](WORKBOOK.md) · [微软授权说明](https://playwright.dev/mcp/configuration/browser-extension)

## 卡住时怎么做

| 看到的情况 | 接下来做什么 |
| --- | --- |
| `/browser-check` 提示未知命令 | 确认「浏览器操作」已启用且版本为 `0.5.0`。安装页提示需要重启时，重开 Harness。 |
| 浏览器缺少扩展 | 在你准备使用的 Edge 或 Chrome 中安装并启用 Playwright Extension，再回 Harness 发送 `/browser-check`。 |
| 连接页找不到演练页 | 确认演练页和 Playwright 扩展位于同一个浏览器资料中。只安装了一边时会自动选中那一边，两边都装时优先 Edge。有多个资料时按下方方法固定一个。 |
| 等待标签页授权超时 | 切到浏览器，关闭旧的 **Connect to Playwright** 页面，重新发送 `/browser-check`。这次选中 **Example Domain** 再点 **Allow**。 |
| 检查通过，普通消息仍报模型或 API 错误 | 打开 Harness 的模型设置，测试当前供应商。连接检查和聊天模型分别运行。 |
| 添加插件时下载失败 | 点上方「下载安装包」存下 `.tgz`，把下载文件的绝对路径粘贴进 **添加插件**。 |

## 升级与选项

已装 `0.4.2` 的用户，等浏览器任务结束后，在 Harness 的插件详情页卸载旧版，再按上方步骤安装并启用 `0.5.0`。网站经验和连接设置保存在 Harness 的数据目录中。 [发布与校验文件](https://github.com/jiusi1-cpu/dsh-browser-runtime/releases/tag/v0.5.0) · [Harness 插件管理说明](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/client/ui-plugin-manager/README.zh.md)

本文使用 DeepSeek Harness `0.2.2-rc.5` 验证。需要固定 Chrome、指定浏览器资料、使用已有授权码或从命令行安装时，参见 [进阶设置](WORKBOOK.md#进阶设置)。本项目采用 [MIT 许可证](LICENSE)。 [新手流程走查与设计依据](docs/ONBOARDING.md)
