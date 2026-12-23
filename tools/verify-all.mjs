// 本地前后端联调验证：覆盖认证、会话管理、模型切换、开关提交、流式 Markdown、
// 多轮历史顺序，并保存有效截图。用法：node tools/verify-all.mjs
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const BASE = process.env.APP_URL ?? "http://127.0.0.1:5173/";
const API = process.env.API_URL ?? "http://127.0.0.1:8000/api";
const SHOTS = new URL("../deliverables/screenshots/", import.meta.url).pathname.replace(
  /^\/([A-Za-z]:)/,
  "$1",
);
mkdirSync(SHOTS, { recursive: true });

const stamp = Date.now().toString().slice(-6);
const username = `web${stamp}`;
const password = "password123";

const consoleErrors = [];
const pageErrors = [];
const results = [];
const sentBodies = [];

function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  -> " + detail : ""}`);
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("console", (msg) => {
  if (msg.type() === "error") {
    const url = msg.location()?.url ?? "";
    if (!url.endsWith("/favicon.ico")) consoleErrors.push(`${msg.text()} @ ${url}`);
  }
});
page.on("pageerror", (err) => pageErrors.push(String(err)));
// 拦截聊天请求，记录实际提交的请求体，用于验证开关状态是否真的提交
page.on("request", (req) => {
  if (req.url().includes("/chat") && req.method() === "POST") {
    try {
      sentBodies.push(JSON.parse(req.postData() ?? "{}"));
    } catch {
      sentBodies.push({ raw: String(req.postData()).slice(0, 200) });
    }
  }
});

try {
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.screenshot({ path: `${SHOTS}08-app-login.png` });
  check("登录页打开", await page.locator("text=DeepSeek 聊天").first().isVisible());

  // 1) 注册
  await page.click('button:has-text("注册")');
  await page.fill('input[placeholder*="3-32"]', username);
  await page.fill('input[type="password"]', password);
  await page.screenshot({ path: `${SHOTS}08-app-register.png` });
  await page.click('button[type="submit"]');
  await page.waitForSelector(".sidebar", { timeout: 15000 });
  check("注册成功并进入聊天界面", await page.locator(".sidebar").isVisible());

  // 2) 会话：新建 / 重命名 / 删除
  await page.click('button:has-text("新建")');
  await page.waitForTimeout(300);
  check("新建会话（空会话状态）", await page.locator(".empty").isVisible());

  await page.fill("textarea", "第一轮：请介绍你自己");
  await page.click('button:has-text("发送")');
  await page.waitForSelector(".markdown-body h2", { timeout: 30000 });
  await page.waitForFunction(() => !document.body.innerText.includes("正在生成"), {
    timeout: 30000,
  });
  await page.waitForTimeout(400);
  const convCount1 = await page.locator(".conversation").count();
  check("会话列表出现该会话", convCount1 === 1, `会话数=${convCount1}`);

  // 标题在流式结束后才更新到侧栏，等待条件成立而不是固定延时
  await page.waitForFunction(
    () => {
      const el = document.querySelector(".conversation-title");
      return !!el && el.textContent && el.textContent.includes("关于「");
    },
    { timeout: 15000 },
  );
  const autoTitle = await page.locator(".conversation-title").first().innerText();
  check("首条消息后自动生成标题", autoTitle.includes("关于「"), autoTitle);

  await page.locator(".conversation").first().locator('button:has-text("重命名")').click();
  await page.fill(".rename-input", "联调验证会话");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(600);
  const renamed = await page.locator(".conversation-title").first().innerText();
  check("重命名会话", renamed.includes("联调验证会话"), renamed);
  await page.screenshot({ path: `${SHOTS}08-app-conversations.png` });

  // 3) 模型下拉切换
  const options = await page.locator("select option").allInnerTexts();
  await page.selectOption("select", "deepseek-v4-pro");
  const selected = await page.locator("select").inputValue();
  check(
    "模型下拉含两个模型且可切换",
    options.length === 2 && selected === "deepseek-v4-pro",
    `选项=${options.join(" / ")}，当前=${selected}`,
  );

  // 4) 开关状态提交到请求 + 5) 思考/搜索面板
  await page.locator("label:has-text('深度思考') input").check();
  await page.locator("label:has-text('联网搜索') input").check();
  await page.fill("textarea", "第二轮：开启思考和联网搜索");
  await page.click('button:has-text("发送")');
  await page.waitForSelector(".citations", { timeout: 30000 });
  await page.waitForFunction(() => !document.body.innerText.includes("正在生成"), {
    timeout: 30000,
  });
  await page.waitForTimeout(400);

  const lastBody = sentBodies[sentBodies.length - 1] ?? {};
  check(
    "开关状态已提交到聊天请求",
    lastBody.thinking === true &&
      lastBody.web_search === true &&
      lastBody.model === "deepseek-v4-pro",
    JSON.stringify({
      model: lastBody.model,
      thinking: lastBody.thinking,
      web_search: lastBody.web_search,
    }),
  );

  const thinkingVisible = await page.locator(".thinking-body").first().isVisible();
  const searchSteps = await page.locator(".search ul li").count();
  const citationCount = await page.locator(".citations ol li").count();
  const roleText = await page.locator(".row.assistant .role").last().innerText();
  check("深度思考面板展示", thinkingVisible);
  check("联网搜索步骤展示", searchSteps >= 2, `${searchSteps} 条步骤`);
  check("来源引用展示", citationCount >= 2, `${citationCount} 条来源`);
  check("模型切换生效", roleText.includes("deepseek-v4-pro"), roleText);
  await page.screenshot({ path: `${SHOTS}08-app-model-switch.png` });
  await page.screenshot({ path: `${SHOTS}08-app-thinking-websearch.png` });

  // 深度思考面板可展开/收起
  await page.locator(".thinking-head").first().click();
  await page.waitForTimeout(200);
  const collapsed = (await page.locator(".thinking-body").count()) === 0;
  await page.locator(".thinking-head").first().click();
  await page.waitForTimeout(200);
  const expanded = await page.locator(".thinking-body").first().isVisible();
  check("深度思考面板可展开与收起", collapsed && expanded);

  // 5) Markdown 渲染完整性（标题/列表/表格/代码块/行内代码）
  const counts = {};
  for (const sel of ["h2", "ul", "ol", "table", "pre code"]) {
    counts[sel] = await page.locator(`.markdown-body ${sel}`).count();
  }
  const inlineCode = await page.locator(".markdown-body p code").count();
  check(
    "Markdown 渲染：标题/列表/表格/代码块/行内代码",
    Object.values(counts).every((n) => n >= 1) && inlineCode >= 1,
    `${JSON.stringify(counts)} 行内代码=${inlineCode}`,
  );
  await page.screenshot({ path: `${SHOTS}08-app-streaming-markdown.png` });

  // 6) 多轮消息后刷新并重新打开会话，检查顺序不颠倒
  await page.locator("label:has-text('深度思考') input").uncheck();
  await page.locator("label:has-text('联网搜索') input").uncheck();
  await page.selectOption("select", "deepseek-flash");
  await page.fill("textarea", "第三轮：普通提问");
  await page.click('button:has-text("发送")');
  await page.waitForFunction(() => !document.body.innerText.includes("正在生成"), {
    timeout: 30000,
  });
  await page.waitForTimeout(500);

  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector(".sidebar", { timeout: 15000 });
  const convAfterReload = await page.locator(".conversation-title").first().innerText();
  check("刷新后保持登录且会话仍在", convAfterReload.includes("联调验证会话"), convAfterReload);

  await page.locator(".conversation-title").first().click();
  await page.waitForSelector(".row", { timeout: 15000 });
  await page.waitForTimeout(800);
  const roles = await page.locator(".row").evaluateAll((nodes) =>
    nodes.map((n) => (n.className.includes("user") ? "user" : "assistant")),
  );
  const expected = ["user", "assistant", "user", "assistant", "user", "assistant"];
  const orderOk =
    roles.length === expected.length && roles.every((r, i) => r === expected[i]);
  check(
    "多轮历史消息顺序不颠倒（刷新后重开会话）",
    orderOk,
    `实际顺序=${roles.join(",")}`,
  );
  await page.screenshot({ path: `${SHOTS}08-app-history-order.png` });

  // 会话切换：新建第二个会话再切回第一个，历史仍在
  await page.click('button:has-text("新建")');
  await page.fill("textarea", "另一个会话的消息");
  await page.click('button:has-text("发送")');
  await page.waitForFunction(() => !document.body.innerText.includes("正在生成"), {
    timeout: 30000,
  });
  await page.waitForTimeout(400);
  const convCount2 = await page.locator(".conversation").count();
  // 等列表稳定后按标题精确定位第一个会话，避免异步刷新时用下标点错
  await page.waitForTimeout(1200);
  const target = page.locator(".conversation-title", { hasText: "联调验证会话" }).first();
  await target.waitFor({ state: "visible", timeout: 15000 });
  await target.click();
  await page.waitForFunction(
    () => document.querySelectorAll(".row .user-text").length >= 3,
    { timeout: 20000 },
  );
  await page.waitForTimeout(600);
  const backCount = await page.locator(".row").count();
  const backUserTexts = await page.locator(".row .user-text").allInnerTexts();
  check(
    "会话切换后历史消息仍在",
    convCount2 === 2 && backCount === 6,
    `会话数=${convCount2}，切回后消息数=${backCount}，用户消息=${JSON.stringify(backUserTexts)}`,
  );

  // 删除会话
  const beforeDelete = await page.locator(".conversation").count();
  await page.locator(".conversation").first().locator('button:has-text("删除")').click();
  await page.waitForTimeout(800);
  const afterDelete = await page.locator(".conversation").count();
  check("删除会话", afterDelete === beforeDelete - 1, `${beforeDelete} -> ${afterDelete}`);
} catch (err) {
  check("执行过程未抛出异常", false, String(err).slice(0, 300));
  await page.screenshot({ path: `${SHOTS}debug-failure.png` }).catch(() => {});
}

check("浏览器控制台无报错", consoleErrors.length === 0, consoleErrors.join(" | "));
check("页面无未捕获异常", pageErrors.length === 0, pageErrors.join(" | "));

const failed = results.filter((item) => !item.ok);
console.log(`\n合计 ${results.length} 项，失败 ${failed.length} 项`);
await browser.close();
process.exit(failed.length === 0 ? 0 : 1);
