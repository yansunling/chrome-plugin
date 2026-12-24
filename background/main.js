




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
        const { action, value, editId } = request;
        if (!["get", "save", "update", "finish", "clear", "delete"].includes(action)) {
            throw new Error("Invalid input history action");
        }
        if (["update", "finish"].includes(action) && (typeof editId !== "string" || editId.length > 80 || !editId)) {
            throw new Error("Invalid input history edit ID");
        }
        // 网站来源以浏览器提供的 sender 为准，不接受页面自报的来源。
        const key = JSON.stringify([new URL(sender.url).origin, request.key]);
        const stored = await chrome.storage.local.get(inputHistoryStorageKey);
        let entries = stored[inputHistoryStorageKey] || [];
        const entry = entries.find(function (item) { return item.key === key; });
        // 旧版存的是字符串数组，首次修改该字段时再转换，已有历史仍然可读。
        let records = entry ? (entry.records || entry.values.map(function (value) { return { value }; })) : [];
        if (action === "get") {
            sendResponse({ ok: true, values: Array.from(new Set(records.map(function (item) {
                return item.value;
            }))).slice(0, 10) });
            return;
        }
        if (action === "save" || action === "update") {
            if (typeof value !== "string" || !value.trim() || value.length > 1000) {
                sendResponse({ ok: true });
                return;
            }
            if (action === "update") {
                records = [{ value, editId }].concat(records.filter(function (item) { return item.editId !== editId; }));
            } else {
                records = [{ value }].concat(records);
            }
        } else if (action === "finish") {
            const record = records.find(function (item) { return item.editId === editId; });
            if (!record) {
                // 用户删除历史后，迟到的结束请求不能恢复被删的内容。
                sendResponse({ ok: true });
                return;
            }
            delete record.editId;
        } else if (action === "delete") {
            if (typeof value !== "string" || value.length > 1000) {
                throw new Error("Invalid input history value");
            }
            records = records.filter(function (item) { return item.value !== value; });
        } else {
            records = [];
        }
        // 编辑中的值独立保留，避免输入过程中的中间值挤掉已完成的历史。
        let editCount = 0;
        const savedValues = new Set();
        records = records.filter(function (item) {
            if (item.editId) {
                return ++editCount <= 10;
            }
            if (savedValues.size >= 10 || savedValues.has(item.value)) {
                return false;
            }
            savedValues.add(item.value);
            return true;
        });
        entries = entries.filter(function (item) { return item.key !== key; });
        if (records.length) {
            const updatedAt = action === "update" || action === "save" ? Date.now() : entry.updatedAt;
            entries.push({ key, records, updatedAt });
            entries.sort(function (a, b) { return b.updatedAt - a.updatedAt; });
        }
        await chrome.storage.local.set({ [inputHistoryStorageKey]: entries.slice(0, 100) });
        sendResponse({ ok: true });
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
