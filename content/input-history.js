(function () {
    const inputTypes = new Set(["text", "search", "email", "tel", "url", "number", "password"]);
    const pending = new Map();
    const composing = new WeakSet();
    const passwordFields = new WeakSet();
    const deletedValues = new WeakMap();
    const nativeAutocomplete = new WeakMap();
    let panelHost = null;
    let panelTarget = null;
    let requestVersion = 0;

    function isSupported(element) {
        return (element instanceof HTMLTextAreaElement ||
            (element instanceof HTMLInputElement && inputTypes.has(element.type))) &&
            !element.disabled && !element.readOnly;
    }

    function canSuggestHistory(element) {
        if (!isSupported(element)) {
            return false;
        }
        if (element.type === "password") {
            // 切换密码明文显示后仍按密码框处理。
            passwordFields.add(element);
        }
        const autocomplete = element.getAttribute("autocomplete") || "";
        const ariaAutocomplete = element.getAttribute("aria-autocomplete");
        return !passwordFields.has(element) &&
            !/(?:^|\s)(?:current-password|new-password|one-time-code|cc-[\w-]+)(?=\s|$)/i.test(autocomplete) &&
            !element.hasAttribute("list") && element.getAttribute("role") !== "combobox" &&
            (!ariaAutocomplete || ariaAutocomplete === "none");
    }

    function pauseNativeAutocomplete(element) {
        const value = element.getAttribute("autocomplete");
        // 只在普通字段聚焦期间关闭 Chrome 的表单历史，保留网页声明的专用自动填充。
        if (value === null || /^(?:on)?$/i.test(value.trim())) {
            nativeAutocomplete.set(element, value);
            element.setAttribute("autocomplete", "off");
        }
    }

    function restoreNativeAutocomplete(element) {
        if (!nativeAutocomplete.has(element)) {
            return;
        }
        const value = nativeAutocomplete.get(element);
        nativeAutocomplete.delete(element);
        if (element.getAttribute("autocomplete") !== "off") {
            return;
        }
        if (value === null) {
            element.removeAttribute("autocomplete");
        } else {
            element.setAttribute("autocomplete", value);
        }
    }

    function stableId(element) {
        const id = element.id;
        // 框架生成的 ID 可能随挂载变化，跳过已知格式以免刷新后查到不同的键。
        return /^(?:el-id-\d+-\d+|el-\d+-\d+|v-\d+|:r[0-9a-z]+:|_r_[0-9a-z]+_)$/i.test(id) ? "" : id;
    }

    function fieldSignature(element) {
        const identity = element.getAttribute("name") || stableId(element) ||
            element.getAttribute("aria-label") || element.getAttribute("placeholder") ||
            Array.from(element.labels || [], function (label) {
                return label.textContent.trim();
            }).filter(Boolean).join(" ");
        return element.tagName + ":" + (element.type || "textarea") + ":" + identity;
    }

    function fieldKey(element) {
        const form = element.form;
        const formKey = form ? (stableId(form) || form.getAttribute("name") ||
            "form-" + Array.from(document.forms).indexOf(form)) : "page";
        const signature = fieldSignature(element);
        // 同一表单的同名字段按位置区分，也包含通过 form 属性关联的外部输入框。
        const peers = Array.from(form ? form.elements : document.querySelectorAll("input, textarea")).filter(function (item) {
            return item.form === form && item.tagName === element.tagName && fieldSignature(item) === signature;
        });
        // 不把查询参数纳入页面标识，避免同一页面更换查询条件后找不到历史。
        return JSON.stringify([location.pathname, location.hash.split("?")[0], formKey, signature,
            peers.indexOf(element)]);
    }

    async function historyRequest(action, key, value, editId) {
        try {
            const result = await chrome.runtime.sendMessage({ type: "inputHistory", action, key, value, editId });
            if (result) {
                return result;
            }
            console.warn("输入历史后台未响应：", action);
        } catch (error) {
            // 扩展重新加载后旧页面上下文会失效，不影响页面本身输入。
            console.warn("输入历史暂不可用，请刷新网页：", error.message);
        }
        return { ok: false };
    }

    function commit(element) {
        const record = pending.get(element);
        if (!record) {
            return;
        }
        clearTimeout(record.timer);
        pending.delete(element);
        return historyRequest("finish", record.key, undefined, record.editId);
    }

    function remember(element) {
        if (!isSupported(element)) {
            return;
        }
        const value = element.value;
        // 页面清空字段时保留待保存的有效快照，避免被后台忽略的值覆盖。
        if (!value.trim() || value.length > 1000) {
            return;
        }
        const key = fieldKey(element);
        // 删除后失焦产生的 change 不应把当前值重新写回；再次编辑才允许记录。
        const deleted = deletedValues.get(element);
        if (deleted && deleted.key === key && deleted.value === value) {
            return;
        }
        let previous = pending.get(element);
        if (previous && previous.key !== key) {
            commit(element);
            previous = null;
        }
        if (previous) {
            clearTimeout(previous.timer);
        }
        // 输入时立即让后台写入。停顿或失焦只结束这一轮编辑，刷新时仍能读到最后一次写入。
        const editId = previous ? previous.editId : Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
        if (!previous || previous.value !== value) {
            historyRequest("update", key, value, editId);
        }
        pending.set(element, { key, value, editId,
            timer: setTimeout(function () { commit(element); }, 1000) });
    }

    function closePanel() {
        requestVersion++;
        if (panelHost) {
            panelHost.remove();
        }
        panelHost = null;
        panelTarget = null;
    }

    function fillValue(element, value) {
        if (!isSupported(element) || !element.isConnected) {
            closePanel();
            return;
        }
        commit(element);
        // 调用原生 setter，让 React 等受控输入框也能接收到值变化。
        const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(prototype, "value").set.call(element, value);
        element.dispatchEvent(new Event("input", { bubbles: true }));
        element.dispatchEvent(new Event("change", { bubbles: true }));
        historyRequest("save", fieldKey(element), value);
        closePanel();
        element.focus();
    }

    function positionPanel() {
        if (!panelHost || !panelTarget || !panelTarget.isConnected) {
            closePanel();
            return;
        }
        const rect = panelTarget.getBoundingClientRect();
        const margin = 8;
        const gap = 4;
        const width = Math.min(Math.max(rect.width, 220), Math.max(0, innerWidth - margin * 2));
        panelHost.style.width = width + "px";
        const height = panelHost.getBoundingClientRect().height;
        const panelTop = rect.bottom + gap + height <= innerHeight - margin ?
            rect.bottom + gap : rect.top - height - gap;
        panelHost.style.left = Math.max(margin, Math.min(rect.left, innerWidth - width - margin)) + "px";
        panelHost.style.top = Math.max(margin, Math.min(panelTop, innerHeight - height - margin)) + "px";
    }

    async function showHistory(element, suggest = false) {
        closePanel();
        const version = requestVersion;
        const key = fieldKey(element);
        const prefix = suggest ? element.value.trim().toLowerCase() : "";
        if (!suggest) {
            // 手动打开完整历史时先结束当前编辑，再从后台读取。
            await commit(element);
            if (version !== requestVersion) {
                return;
            }
        }
        const result = await historyRequest("get", key);
        if (version !== requestVersion || !element.isConnected || document.activeElement !== element ||
            !isSupported(element) || (suggest && !canSuggestHistory(element)) || fieldKey(element) !== key) {
            return;
        }
        const values = result.ok ? Array.from(new Set(result.values)).filter(function (value) {
            // 自动建议按前缀筛选，当前已输入的完整内容无需再回填。
            const normalized = value.toLowerCase();
            return !prefix || (normalized !== prefix && normalized.startsWith(prefix));
        }) : [];
        if (suggest && result.ok && !values.length) {
            return;
        }
        panelTarget = element;
        panelHost = document.createElement("div");
        panelHost.style.cssText = "all:initial;position:fixed!important;z-index:2147483647!important;display:block!important;";
        // 用 Shadow DOM 隔离站点样式；历史文本仅用 textContent 渲染。
        const shadow = panelHost.attachShadow({ mode: "closed" });
        const style = document.createElement("style");
        style.textContent = `
            :host { color-scheme: light; }
            .panel { box-sizing:border-box; background:#fff; color:#222; border:1px solid #d9d9d9;
                border-radius:6px; box-shadow:0 4px 16px #0003; font:13px/1.5 system-ui,sans-serif; }
            .header { display:flex; align-items:center; justify-content:space-between; padding:8px 10px;
                border-bottom:1px solid #eee; gap:12px; }
            .list { max-height:min(240px,50vh); overflow:auto; }
            button { font:inherit; cursor:pointer; }
            .clear { background:transparent; color:#1677ff; border:0; padding:0; white-space:nowrap; }
            .row { display:flex; align-items:center; border-bottom:1px solid #f0f0f0; }
            .delete { flex:none; border:0; background:transparent; color:#cf1322; padding:8px;
                white-space:nowrap; }
            .value { display:block; box-sizing:border-box; flex:1; min-width:0; text-align:left; border:0;
                background:#fff; color:#222; padding:8px 10px;
                white-space:pre-wrap; overflow-wrap:anywhere; max-height:100px; overflow:auto; }
            .value:hover,.value:focus-visible { background:#e6f4ff; }
            .empty { padding:12px 10px; color:#777; }
        `;
        const panel = document.createElement("div");
        panel.className = "panel";
        panel.setAttribute("role", "region");
        panel.setAttribute("aria-label", "输入历史");
        const header = document.createElement("div");
        header.className = "header";
        const title = document.createElement("span");
        title.textContent = "输入历史（点击回填）";
        header.appendChild(title);
        if (values.length) {
            const clear = document.createElement("button");
            clear.type = "button";
            clear.className = "clear";
            clear.textContent = "清空历史";
            clear.addEventListener("click", async function () {
                clear.disabled = true;
                const cleared = await historyRequest("clear", key);
                if (version !== requestVersion) {
                    return;
                }
                if (cleared.ok) {
                    deletedValues.set(element, { key: key, value: element.value });
                    closePanel();
                } else {
                    clear.disabled = false;
                    clear.textContent = "清空失败，重试";
                }
            });
            header.appendChild(clear);
        }
        panel.appendChild(header);
        const list = document.createElement("div");
        list.className = "list";
        values.forEach(function (value) {
            const row = document.createElement("div");
            row.className = "row";
            const button = document.createElement("button");
            button.type = "button";
            button.className = "value";
            button.textContent = value;
            button.addEventListener("click", function () { fillValue(element, value); });
            const remove = document.createElement("button");
            remove.type = "button";
            remove.className = "delete";
            remove.textContent = "删除";
            remove.setAttribute("aria-label", "删除此条历史");
            remove.addEventListener("click", async function (event) {
                event.stopPropagation();
                remove.disabled = true;
                button.disabled = true;
                const removed = await historyRequest("delete", key, value);
                if (version !== requestVersion) {
                    return;
                }
                if (!removed.ok) {
                    remove.disabled = false;
                    button.disabled = false;
                    remove.textContent = "删除失败，重试";
                    return;
                }
                if (element.value === value) {
                    deletedValues.set(element, { key: key, value: value });
                }
                row.remove();
                if (!list.childElementCount) {
                    const clear = header.querySelector(".clear");
                    if (clear) {
                        clear.remove();
                    }
                    const empty = document.createElement("div");
                    empty.className = "empty";
                    empty.textContent = "暂无历史，输入后自动记录";
                    list.appendChild(empty);
                }
                positionPanel();
            });
            row.append(button, remove);
            list.appendChild(row);
        });
        if (!values.length) {
            const empty = document.createElement("div");
            empty.className = "empty";
            empty.textContent = result.ok ? "暂无历史，输入后自动记录" : "历史读取失败，请刷新网页重试";
            list.appendChild(empty);
        }
        panel.appendChild(list);
        shadow.append(style, panel);
        // 点击历史项时保留原输入框焦点，避免 blur 提前触发表单校验。
        panelHost.addEventListener("mousedown", function (event) { event.preventDefault(); });
        document.documentElement.appendChild(panelHost);
        positionPanel();
    }

    // 委托监听兼容异步创建的表单；只记录用户输入，避免现有自动填充产生测试数据历史。
    document.addEventListener("paste", function (event) {
        const element = event.target;
        if (!event.isTrusted || !isSupported(element)) {
            return;
        }
        closePanel();
        deletedValues.delete(element);
        const key = fieldKey(element);
        // paste 发生在默认插入之前，下一轮读取实际结果，兼容页面自行处理粘贴。
        setTimeout(function () {
            if (element.isConnected && isSupported(element) && fieldKey(element) === key) {
                remember(element);
                commit(element);
                if (document.activeElement === element && canSuggestHistory(element)) {
                    showHistory(element, true);
                }
            }
        }, 0);
    }, true);
    document.addEventListener("input", function (event) {
        if (event.isTrusted && isSupported(event.target)) {
            closePanel();
            deletedValues.delete(event.target);
            if (event.isComposing || composing.has(event.target)) {
                return;
            }
            remember(event.target);
            if (canSuggestHistory(event.target)) {
                showHistory(event.target, true);
            }
        }
    }, true);
    document.addEventListener("compositionstart", function (event) {
        if (event.isTrusted && isSupported(event.target)) {
            composing.add(event.target);
        }
    }, true);
    document.addEventListener("compositionend", function (event) {
        if (event.isTrusted && isSupported(event.target)) {
            composing.delete(event.target);
            remember(event.target);
            if (canSuggestHistory(event.target)) {
                showHistory(event.target, true);
            }
        }
    }, true);
    document.addEventListener("change", function (event) {
        if (event.isTrusted) {
            remember(event.target);
            commit(event.target);
        }
    }, true);
    document.addEventListener("focus", function (event) {
        if (canSuggestHistory(event.target)) {
            pauseNativeAutocomplete(event.target);
        }
    }, true);
    document.addEventListener("blur", function (event) {
        restoreNativeAutocomplete(event.target);
        commit(event.target);
        if (event.target === panelTarget) {
            closePanel();
        }
    }, true);
    document.addEventListener("dblclick", function (event) {
        if (isSupported(event.target)) {
            showHistory(event.target);
        }
    }, true);
    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape") {
            closePanel();
        } else if (event.key === "Enter" && !event.isComposing) {
            commit(event.target);
        }
    }, true);
    document.addEventListener("pointerdown", function (event) {
        if (event.target !== panelHost && event.target !== panelTarget) {
            closePanel();
        }
    }, true);
    document.addEventListener("focusin", function (event) {
        if (canSuggestHistory(event.target)) {
            showHistory(event.target, true);
        } else if (event.target !== panelHost && event.target !== panelTarget) {
            closePanel();
        }
    }, true);
    function flushPending() {
        pending.forEach(function (_, element) { commit(element); });
    }
    document.addEventListener("submit", flushPending, true);
    document.addEventListener("visibilitychange", function () {
        // 切换标签页时结束本轮编辑。
        if (document.visibilityState === "hidden") {
            flushPending();
        }
    });
    window.addEventListener("pagehide", flushPending);
    window.addEventListener("hashchange", closePanel);
    window.addEventListener("popstate", closePanel);
    window.addEventListener("resize", positionPanel);
    document.addEventListener("scroll", function (event) {
        // 滚动页面时让面板跟随输入框，也避免取消正在读取的历史。
        if (panelHost && event.target !== panelHost) {
            positionPanel();
        }
    }, true);
})();
