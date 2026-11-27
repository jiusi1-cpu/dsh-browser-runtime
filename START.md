## 连接浏览器

1. 用 Edge 或 Chrome 打开官方商店，安装微软 Playwright 扩展。 [安装浏览器扩展](https://chromewebstore.google.com/detail/playwright-extension/mmlmfjhmonkocbjadbfplnigmagldckm)
2. 在同一个浏览器打开演练页。回到 Harness，在会话输入框单独发送 `/browser-check`。 [打开演练页](https://example.com/)
3. 切回浏览器，找到 **Connect to Playwright**。选中 **Example Domain** 并点 **Allow**，再回 Harness 查看输入框附近的结果。

看到「连接检查通过」后，可以在会话里试一句「请用浏览器操作读取我授权的标签页，告诉我页面的主标题」。

自动选择时，两种浏览器都装了扩展会优先连接 Edge。 [查看完整教程和排错](https://github.com/jiusi1-cpu/dsh-browser-runtime#卡住时怎么做)
