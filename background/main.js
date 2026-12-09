




// 在后台串行读写，避免多个标签页同时保存时互相覆盖历史。
const inputHistoryStorageKey = "inputHistoryV1";
let inputHistoryQueue = Promise.resolve();

chrome.runtime.onMessage.addListener(function (request, sender, sendResponse) {
    if (!request || request.type !== "inputHistory") {
        return;
    }
    inputHistoryQueue = inputHistoryQueue.then(async function () {
        if (!sender.tab || !sender.url || typeof request.key !== "string" || request.key.length > 4000) {
            throw new Error("Invalid input history request");
        }
        if (!["get", "save", "clear", "delete"].includes(request.action)) {
            throw new Error("Invalid input history action");
        }
        // 网站来源以浏览器提供的 sender 为准，不接受页面自报的来源。
        const key = JSON.stringify([new URL(sender.url).origin, request.key]);
        const stored = await chrome.storage.local.get(inputHistoryStorageKey);
        let entries = stored[inputHistoryStorageKey] || [];
        let entry = entries.find(function (item) { return item.key === key; });
        if (request.action === "save") {
            if (typeof request.value !== "string" || !request.value.trim() || request.value.length > 1000) {
                sendResponse({ ok: true });
                return;
            }
            if (!entry) {
                entry = { key: key, values: [], updatedAt: 0 };
                entries.push(entry);
            }
            // 按完整原文去重，保留最近一次使用顺序，不改动密码中的空格等字符。
            entry.values = Array.from(new Set([request.value].concat(entry.values))).slice(0, 10);
            entry.updatedAt = Date.now();
            // 限制总容量，保留最近使用的 100 个字段，每个字段最多 10 条。
            entries.sort(function (a, b) { return b.updatedAt - a.updatedAt; });
            await chrome.storage.local.set({ [inputHistoryStorageKey]: entries.slice(0, 100) });
        } else if (request.action === "delete") {
            if (typeof request.value !== "string" || request.value.length > 1000) {
                throw new Error("Invalid input history value");
            }
            if (entry) {
                entry.values = entry.values.filter(function (value) { return value !== request.value; });
                if (!entry.values.length) {
                    entries = entries.filter(function (item) { return item.key !== key; });
                }
                await chrome.storage.local.set({ [inputHistoryStorageKey]: entries });
            }
        } else if (request.action === "clear") {
            entries = entries.filter(function (item) { return item.key !== key; });
            await chrome.storage.local.set({ [inputHistoryStorageKey]: entries });
        }
        sendResponse({ ok: true, values: request.action === "get" && entry ? Array.from(new Set(entry.values)) : [] });
    }).catch(function (error) {
        console.warn("输入历史操作失败：", error.message);
        sendResponse({ ok: false });
    });
    return true;
});

chrome.tabs.onUpdated.addListener(function(tabId, changeInfo, tab) {

    if(tab.url=='https://tlwl.uat.tuolong56.com/portalv-page/#/homePage'&&changeInfo.status == "loading"){
        chrome.tabs.sendMessage(tabId,{type:'toMainIndex', tab:tab}, function(response){
            console.log('来自content的回复：'+response);
        });
    }
});



//快捷方式自动填充
chrome.commands.onCommand.addListener((command) => {
   if(command=='myCommand'){
       chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
           console.log(tabs);
           chrome.tabs.sendMessage(tabs[0].id, {type:'toFilter', tab:tabs[0],time:new Date().getTime()}, function (response) {
               console.log("Send Success");
           });
       });
   }
});

/*
chrome.webRequest.onBeforeRequest.addListener(
    function(details) {
        alert(JSON.stringify(details));
        return {cancel: false};
    },
    {
        urls: ["http://!*!/!*", "https://!*!/!*"],
        types: ["main_frame"]
    },
    ["blocking"]
);*/
