# 115 播放无缓存修复

仅针对 `https://115.com/players/video/*`，通过 Chrome 的 `chrome.debugger` API 对当前标签页设置：

```text
Network.setCacheDisabled { cacheDisabled: true }
```

效果与 DevTools → Network → **Disable cache** 相同：不让原生媒体 Range 请求命中 HTTP 缓存后向 CDN 发送 `If-None-Match` / `If-Modified-Since`，从而避开 CDN 返回 `304`、Chrome 不断重试分片的循环。

## 安装

1. 打开 `chrome://extensions`，启用右上角“开发者模式”。
2. 点击“加载未打包的扩展程序”，选择本目录。
3. 打开或刷新 115 在线播放页。扩展图标出现绿色 `ON` 表示当前标签页已接管。
4. 点击扩展图标可查看当前接管状态和本次会话收到的 HTTP 状态码统计。

Chrome 会在地址栏下显示“此扩展正在调试浏览器”的提示，这是使用 `chrome.debugger` 的固定安全提示。扩展只监听 115 播放页，不读取或修改视频文件，也不上传数据。

## 行为与限制

- 只对匹配的 115 播放标签页启用缓存旁路，其他标签页保持正常缓存。
- 扩展 Service Worker 会自动重连；若打开 DevTools 暂时接管了调试会话，关闭 DevTools 后扩展会自动恢复。
- 若用户手动关闭了 Chrome 的调试提示，该标签页会停止接管；刷新播放页可重新启用。
- 这是浏览器侧规避：禁用缓存后 Range 响应需要重新下载，流量可能高于正常缓存播放。根治仍需 115/CDN 修复带 `Range` 的条件请求返回 `304` 的问题。
- 需要时在 `chrome://extensions` 禁用或移除此扩展即可撤销；关闭标签页也会自动解除调试会话。
