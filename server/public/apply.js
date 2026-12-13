(() => {
  "use strict";

  const API_BASE = String(window.__SHARE_API_BASE__ || location.origin).replace(/\/+$/, "");
  const form = document.getElementById("spaceForm");
  const formView = document.getElementById("formView");
  const successView = document.getElementById("successView");
  const errorBox = document.getElementById("formError");
  const createBtn = document.getElementById("createBtn");
  const endpointValue = document.getElementById("endpointValue");
  const tokenValue = document.getElementById("tokenValue");
  const againBtn = document.getElementById("againBtn");

  const showError = (message) => {
    errorBox.textContent = message;
    errorBox.hidden = false;
  };

  const clearError = () => {
    errorBox.hidden = true;
    errorBox.textContent = "";
  };

  const copyText = async (value, button) => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const area = document.createElement("textarea");
      area.value = value;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    const old = button.textContent;
    button.textContent = "已复制";
    setTimeout(() => { button.textContent = old; }, 1400);
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearError();
    const name = document.getElementById("spaceName").value.trim();
    const email = document.getElementById("spaceEmail").value.trim();
    const invite = document.getElementById("spaceInvite").value.trim();
    if (!name) {
      showError("请填写空间名称。");
      return;
    }
    createBtn.disabled = true;
    createBtn.textContent = "正在创建…";
    try {
      const response = await fetch(`${API_BASE}/api/spaces`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, invite }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 403) throw new Error("邀请码不正确，或当前内测需要邀请码。");
        if (response.status === 404) throw new Error("云空间服务正在部署中，请稍后再试。");
        if (response.status === 429) throw new Error("创建太频繁，请稍后再试。");
        throw new Error(data.error || "创建失败，请稍后再试。");
      }
      endpointValue.textContent = data.endpoint || API_BASE;
      tokenValue.textContent = data.token || "";
      formView.hidden = true;
      successView.hidden = false;
      successView.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      showError(error.message || "网络错误，请稍后再试。");
    } finally {
      createBtn.disabled = false;
      createBtn.textContent = "创建云分享空间";
    }
  });

  document.querySelectorAll("[data-copy]").forEach((button) => {
    button.addEventListener("click", () => {
      const target = document.getElementById(button.dataset.copy);
      if (target && target.textContent) copyText(target.textContent, button);
    });
  });

  againBtn.addEventListener("click", () => {
    successView.hidden = true;
    formView.hidden = false;
    form.reset();
    clearError();
  });
})();
