// 标题合并逻辑回归：手动重命名与后端标题的优先级、刷新后标题来源。
// 用法：node tools/verify-title-merge.mjs
import { chromium } from "playwright-core";

const API = process.env.API_URL ?? "http://127.0.0.1:8000/api";
const results = [];
const consoleErrors = [];
function check(name, ok, detail = "") {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  -> " + detail : ""}`);
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("console", (m) => {
  if (m.type() === "error") {
    const url = m.location()?.url ?? "";
    if (!url.endsWith("/favicon.ico")) consoleErrors.push(`${m.text()} @ ${url}`);
  }
});

async function backendTitles(token) {
  const r = await fetch(`${API}/conversations`, { headers: { Authorization: `Bearer ${token}` } });
  return (await r.json()).map((c) => c.title);
}

try {
  await page.goto(BASE_URL(), { waitUntil: "networkidle" });
  const u = "tm" + Date.now().toString().slice(-5);
  await page.click('button:has-text("注册")');
  await page.fill('input[placeholder*="3-32"]', u);
  await page.fill('input[type="password"]', "password123");
  await page.click('button[type="submit"]');
  await page.waitForSelector(".sidebar", { timeout: 15000 });
  const token = await page.evaluate(() => localStorage.getItem("dschat_token"));

  // 发一条消息，得到自动生成的标题
  await page.fill("textarea", "自动标题生成");
  await page.click('button:has-text("发送")');
  await page.waitForFunction(
    () => {
      const el = document.querySelector(".conversation-title");
      return !!el && el.textContent && el.textContent.includes("关于「");
    },
    { timeout: 20000 },
  );
  const autoTitle = await page.locator(".conversation-title").first().innerText();

  // 4) 手动重命名：后端返回的标题应覆盖本地临时标题
  await page.locator(".conversation").first().locator('button:has-text("重命名")').click();
  await page.fill(".rename-input", "手动重命名的标题");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(900);
  const afterRename = await page.locator(".conversation-title").first().innerText();
  const backendAfterRename = await backendTitles(token);
  check(
    "手动重命名后，后端返回的标题覆盖了本地标题",
    afterRename.includes("手动重命名的标题") && backendAfterRename[0] === "手动重命名的标题",
    `侧栏=${afterRename}，后端=${backendAfterRename[0]}`,
  );

  // 重命名后再发一条消息：手动标题不得被自动标题覆盖
  await page.fill("textarea", "重命名后再发一条消息");
  await page.click('button:has-text("发送")');
  await page.waitForFunction(() => !document.body.innerText.includes("正在生成"), {
    timeout: 30000,
  });
  await page.waitForTimeout(900);
  const afterSecond = await page.locator(".conversation-title").first().innerText();
  const backendAfterSecond = await backendTitles(token);
  check(
    "重命名后发送新消息，手动标题不被自动标题覆盖",
    afterSecond.includes("手动重命名的标题") && backendAfterSecond[0] === "手动重命名的标题",
    `侧栏=${afterSecond}，后端=${backendAfterSecond[0]}`,
  );

  // 6) 刷新后加载的是后端已保存标题，而不是前端残留标题
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector(".sidebar", { timeout: 15000 });
  await page.waitForTimeout(600);
  const afterReload = await page.locator(".conversation-title").first().innerText();
  const backendAfterReload = await backendTitles(token);
  check(
    "刷新后加载的是后端已保存标题，而非前端残留标题",
    afterReload === backendAfterReload[0] && afterReload.includes("手动重命名的标题"),
    `侧栏=${afterReload}，后端=${backendAfterReload[0]}`,
  );
} catch (err) {
  check("执行过程未抛出异常", false, String(err).slice(0, 300));
}

check("浏览器控制台无报错", consoleErrors.length === 0, consoleErrors.join(" | "));
const failed = results.filter((r) => !r.ok);
console.log(`\n合计 ${results.length} 项，失败 ${failed.length} 项`);
await browser.close();
process.exit(failed.length === 0 ? 0 : 1);

function BASE_URL() {
  return process.env.APP_URL ?? "http://127.0.0.1:5173/";
}
