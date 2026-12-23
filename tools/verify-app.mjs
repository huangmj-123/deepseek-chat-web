// 端到端交互验证脚本：用本机 Chrome 驱动真实页面，验证各项功能并截图。
// 用法：node tools/verify-app.mjs
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const BASE = process.env.APP_URL ?? "http://127.0.0.1:5173/";
const SHOTS = new URL("../deliverables/screenshots/", import.meta.url).pathname.replace(
  /^\/([A-Za-z]:)/,
  "$1",
);
mkdirSync(SHOTS, { recursive: true });

const stamp = Date.now().toString().slice(-6);
const username = `stu${stamp}`;
const password = "password123";

const consoleErrors = [];
const pageErrors = [];
const results = [];

function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  -> " + detail : ""}`);
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("console", (msg) => {
  if (msg.type() === "error") {
    const url = msg.location()?.url ?? "";
    // 报错文本里不含 URL，需按来源地址判断是否为 favicon
    if (!url.endsWith("/favicon.ico")) consoleErrors.push(`${msg.text()} @ ${url}`);
  }
});
page.on("pageerror", (err) => pageErrors.push(String(err)));

try {
  await page.goto(BASE, { waitUntil: "networkidle" });
  check("页面打开", await page.locator("text=DeepSeek 聊天").first().isVisible());

  // 1. 注册
  await page.click('button:has-text("注册")');
  await page.fill('input[placeholder*="3-32"]', username);
  await page.fill('input[type="password"]', password);
  await page.screenshot({ path: `${SHOTS}08-app-register.png` });
  await page.click('button[type="submit"]');
  await page.waitForSelector(".sidebar", { timeout: 15000 });
  check("注册并自动登录", await page.locator(".sidebar").isVisible());

  // 2. 发送普通消息：流式 + Markdown
  await page.fill("textarea", "请介绍一下你自己");
  await page.screenshot({ path: `${SHOTS}08-app-chat-empty.png` });
  await page.click('button:has-text("发送")');
  // 流式是逐块到达的：先等标题出现，再等整条回复生成完毕，然后才断言各种元素
  await page.waitForSelector(".markdown-body h2", { timeout: 30000 });
  const streamedDuringGeneration = await page.locator(".markdown-body").first().isVisible();
  await page.waitForFunction(() => !document.body.innerText.includes("正在生成"), {
    timeout: 30000,
  });
  await page.waitForTimeout(500);
  const counts = {};
  for (const sel of ["h2", "ul", "ol", "table", "pre code"]) {
    counts[sel] = await page.locator(`.markdown-body ${sel}`).count();
  }
  const markdownOk = Object.values(counts).every((n) => n >= 1);
  check(
    "流式输出与 Markdown 渲染（标题/列表/表格/代码块）",
    markdownOk,
    `生成中可见=${streamedDuringGeneration} 元素数=${JSON.stringify(counts)}`,
  );
  await page.screenshot({ path: `${SHOTS}08-app-streaming-markdown.png`, fullPage: false });

  // 3. 深度思考 + 联网搜索 + 模型切换
  await page.selectOption("select", "deepseek-v4-pro");
  await page.check('input[type="checkbox"]:near(:text("深度思考"))').catch(async () => {
    await page.locator("label:has-text('深度思考') input").check();
  });
  await page.locator("label:has-text('联网搜索') input").check();
  await page.fill("textarea", "深度思考和联网搜索都能用吗");
  await page.click('button:has-text("发送")');
  await page.waitForSelector(".citations", { timeout: 30000 });

  const thinkingVisible = await page.locator(".thinking-body").first().isVisible();
  const searchVisible = await page.locator(".search ul li").first().isVisible();
  const citationCount = await page.locator(".citations ol li").count();
  const assistantRole = await page.locator(".row.assistant .role").last().innerText();
  check("深度思考展示", thinkingVisible);
  check("联网搜索步骤展示", searchVisible);
  check("来源列表展示", citationCount >= 2, `${citationCount} 条来源`);
  check("模型切换生效", assistantRole.includes("deepseek-v4-pro"), assistantRole);
  await page.screenshot({ path: `${SHOTS}08-app-thinking-websearch.png` });

  // 4. 会话管理：新建 / 重命名 / 删除
  const beforeCount = await page.locator(".conversation").count();
  await page.click('button:has-text("新建")');
  await page.fill("textarea", "第二个会话的消息");
  await page.click('button:has-text("发送")');
  await page.waitForSelector(".markdown-body", { timeout: 30000 });
  await page.waitForTimeout(800);
  const afterCount = await page.locator(".conversation").count();
  check("新建会话", afterCount === beforeCount + 1, `${beforeCount} -> ${afterCount}`);

  await page.locator(".conversation").first().locator('button:has-text("重命名")').click();
  await page.fill(".rename-input", "课程作业演示会话");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(800);
  const renamed = await page.locator(".conversation-title").first().innerText();
  check("重命名会话", renamed.includes("课程作业演示会话"), renamed);
  await page.screenshot({ path: `${SHOTS}08-app-conversations.png` });

  const countBeforeDelete = await page.locator(".conversation").count();
  await page.locator(".conversation").first().locator('button:has-text("删除")').click();
  await page.waitForTimeout(800);
  const countAfterDelete = await page.locator(".conversation").count();
  check("删除会话", countAfterDelete === countBeforeDelete - 1, `${countBeforeDelete} -> ${countAfterDelete}`);

  // 5. 刷新后登录态与历史仍在
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector(".sidebar", { timeout: 15000 });
  check("刷新后保持登录", await page.locator(".sidebar").isVisible());
} catch (err) {
  check("执行过程未抛出异常", false, String(err));
  await page.screenshot({ path: `${SHOTS}debug-failure.png` }).catch(() => {});
}

check("浏览器控制台无报错", consoleErrors.length === 0, consoleErrors.join(" | "));
check("页面无未捕获异常", pageErrors.length === 0, pageErrors.join(" | "));

const failed = results.filter((item) => !item.ok);
console.log(`\n合计 ${results.length} 项，失败 ${failed.length} 项`);
await browser.close();
process.exit(failed.length === 0 ? 0 : 1);
