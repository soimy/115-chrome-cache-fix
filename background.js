const VIDEO_PAGE = /^https:\/\/115\.com\/players\/video\//;
const SWEEP_ALARM = "sweep-115-player-tabs";
const attachedTabs = new Set();
const userStoppedTabs = new Set();
const stats = new Map();
const queues = new Map();

function emptyStats() {
  return { statuses: {}, last: null };
}

async function paint(tabId, state, title) {
  const text = state === "attached" ? "ON" : state === "waiting" ? "!" : "";
  const color = state === "attached" ? "#188038" : "#e37400";
  await chrome.action.setBadgeText({ tabId, text }).catch(() => {});
  await chrome.action.setBadgeBackgroundColor({ tabId, color }).catch(() => {});
  await chrome.action.setTitle({ tabId, title }).catch(() => {});
}

async function detachTab(tabId) {
  attachedTabs.delete(tabId);
  stats.delete(tabId);
  try {
    await chrome.debugger.detach({ tabId });
  } catch {}
}

async function syncTab(tabId) {
  let tab;
  try {
    tab = await chrome.tabs.get(tabId);
  } catch {
    attachedTabs.delete(tabId);
    stats.delete(tabId);
    return;
  }

  if (!tab.url || !VIDEO_PAGE.test(tab.url) || userStoppedTabs.has(tabId)) {
    await detachTab(tabId);
    if (!tab.url || !VIDEO_PAGE.test(tab.url)) await paint(tabId, "idle", "115 播放无缓存修复");
    return;
  }

  let newlyAttached = false;
  try {
    if (!attachedTabs.has(tabId)) {
      try {
        await chrome.debugger.attach({ tabId }, "1.3");
        newlyAttached = true;
      } catch (error) {
        if (!/already attached/i.test(String(error))) throw error;
      }
    }
    await chrome.debugger.sendCommand({ tabId }, "Network.enable");
    await chrome.debugger.sendCommand({ tabId }, "Network.setCacheDisabled", {
      cacheDisabled: true,
    });
    attachedTabs.add(tabId);
    if (!stats.has(tabId)) stats.set(tabId, emptyStats());
    await paint(tabId, "attached", "115 播放无缓存修复：已接管当前标签页");
  } catch (error) {
    if (newlyAttached) {
      await chrome.debugger.detach({ tabId }).catch(() => {});
    }
    attachedTabs.delete(tabId);
    await paint(tabId, "waiting", `115 播放修复等待重试：${error.message || error}`);
  }
}

function queueSync(tabId) {
  const previous = queues.get(tabId) || Promise.resolve();
  const next = previous
    .catch(() => {})
    .then(() => syncTab(tabId))
    .catch(() => {});
  queues.set(tabId, next);
  next.finally(() => {
    if (queues.get(tabId) === next) queues.delete(tabId);
  });
  return next;
}

async function sweep() {
  let tabs;
  try {
    tabs = await chrome.tabs.query({});
  } catch {
    return;
  }
  const activeTargets = new Set();
  for (const tab of tabs) {
    if (tab.url && VIDEO_PAGE.test(tab.url) && !userStoppedTabs.has(tab.id)) {
      activeTargets.add(tab.id);
    }
  }
  const work = [];
  for (const tabId of activeTargets) {
    if (!attachedTabs.has(tabId)) work.push(queueSync(tabId));
  }
  for (const tabId of [...attachedTabs]) {
    if (!activeTargets.has(tabId)) work.push(queueSync(tabId));
  }
  await Promise.all(work);
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url) userStoppedTabs.delete(tabId);
  if (changeInfo.url || changeInfo.status === "loading" || changeInfo.status === "complete") {
    queueSync(tabId);
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  attachedTabs.delete(tabId);
  userStoppedTabs.delete(tabId);
  stats.delete(tabId);
});

chrome.debugger.onEvent.addListener((source, method, params) => {
  if (method !== "Network.responseReceived" || source.tabId == null) return;
  const current = stats.get(source.tabId) || emptyStats();
  const status = params.response.status;
  current.statuses[status] = (current.statuses[status] || 0) + 1;
  current.last = status;
  stats.set(source.tabId, current);
});

chrome.debugger.onDetach.addListener((source, reason) => {
  const tabId = source.tabId;
  if (tabId == null) return;
  const wasAttached = attachedTabs.delete(tabId);
  if (reason === "canceled_by_user") {
    userStoppedTabs.add(tabId);
    paint(tabId, "idle", "115 播放无缓存修复：已被手动停止");
  } else if (reason === "replaced_with_devtools") {
    paint(tabId, "waiting", "115 播放无缓存修复：DevTools 正在占用，关闭后自动恢复");
  } else if (reason !== "target_closed" && wasAttached) {
    paint(tabId, "waiting", "115 播放无缓存修复：正在重新连接");
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "status") return;
  sweep().finally(() => {
    sendResponse({
      rows: [...stats.entries()].map(([tabId, value]) => ({
        tabId,
        attached: attachedTabs.has(tabId),
        statuses: value.statuses,
        last: value.last,
      })),
    });
  });
  return true;
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === SWEEP_ALARM) sweep();
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create(SWEEP_ALARM, { periodInMinutes: 0.5 });
  sweep();
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create(SWEEP_ALARM, { periodInMinutes: 0.5 });
  sweep();
});

chrome.alarms.get(SWEEP_ALARM).then((alarm) => {
  if (!alarm) chrome.alarms.create(SWEEP_ALARM, { periodInMinutes: 0.5 });
  sweep();
});
