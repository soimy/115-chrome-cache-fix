const statusNode = document.getElementById("status");
const statsNode = document.getElementById("stats");

chrome.runtime.sendMessage({ type: "status" }, (reply) => {
  const rows = reply?.rows || [];
  const active = rows.filter((row) => row.attached);
  statusNode.textContent = active.length
    ? `已接管 ${active.length} 个播放标签页`
    : "当前没有已接管的 115 播放页";
  statsNode.textContent = rows.length
    ? rows
        .map((row) => {
          const http = Object.entries(row.statuses)
            .map(([code, count]) => `${code}: ${count}`)
            .join("  ");
          return `标签页 ${row.tabId} · ${row.attached ? "已启用" : "等待中"}\n响应统计：${http || "等待播放请求"}`;
        })
        .join("\n\n")
    : "在 115 在线播放页打开后会自动启用。";
});
