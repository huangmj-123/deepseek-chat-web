// 容器化部署冒烟测试：访问 http://localhost:8080，完成注册登录与聊天，并截图。
// 用法：node tools/smoke-docker.mjs
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const BASE = process.env.APP_URL ?? "http://localhost:8080/";
const SHOTS = new URL("../deliverables/screenshots/", import.meta.url).pathname.replace(
  /^\/([A-Za-z]:)/,
  "$1",
);
mkdirSync(SHOTS, { recursive: true });

const results = [];
const consoleErrors = [];
const failedRequests = [];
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
page.on("pageerror", (e) => consoleErrors.push("pageerror: " + e.message));
page.on("response", (r) => {
  if (r.status() >= 400 && !r.url().endsWith("/favicon.ico")) {
    failedRequests.push(`${r.status()} ${r.url()}`);
  }
});

try {
  await page.goto(BASE, { waitUntil: "networkidle", timeout: 30000 });
  const title = await page.title();
  check("页面打开（容器提供的静态资源）", title.includes("DeepSeek"), `title=${title}`);
  await page.screenshot({ path: `${SHOTS}07-docker-login-page.png` });

  const u = "docker" + Date.now().toString().slice(-5);
  await page.click('button:has-text("注册")');
  await page.fill('input[placeholder*="3-32"]', u);
  await page.fill('input[type="password"]', "password123");
  await page.click('button[type="submit"]');
  await page.waitForSelector(".sidebar", { timeout: 20000 });
  check("容器内注册并登录成功", await page.locator(".sidebar").isVisible(), `用户=${u}`);

  // 通过 nginx 反代访问后端接口
  const health = await page.evaluate(async () => {
    const r = await fetch("/api/health");
    return { status: r.status, body: await r.json() };
  });
  check(
    "经 nginx 反代访问 /api/health",
    health.status === 200 && health.body.database === "up",
    JSON.stringify(health.body),
  );

  // 聊天冒烟：发消息，看流式 Markdown
  await page.fill("textarea", "容器化部署冒烟测试");
  await page.click('button:has-text("发送")');
  await page.waitForSelector(".markdown-body h2", { timeout: 30000 });
  check("流式回复开始渲染", await page.locator(".markdown-body h2").first().isVisible());
  // 「正在生成」在第一个字出现时就消失，不能用作“流式结束”的判断；
  // 代码块位于回复末尾，等它出现才说明整条回复渲染完毕
  await page.waitForSelector(".markdown-body pre code", { timeout: 30000 });
  await page.waitForTimeout(500);
  const counts = {};
  for (const sel of ["h2", "ul", "ol", "table", "pre code"]) {
    counts[sel] = await page.locator(`.markdown-body ${sel}`).count();
  }
  check(
    "容器内 Markdown 渲染（标题/列表/表格/代码块）",
    Object.values(counts).every((n) => n >= 1),
    JSON.stringify(counts),
  );
  await page.screenshot({ path: `${SHOTS}07-docker-running.png` });

  // 深度思考 + 联网搜索 + 模型切换
  await page.selectOption("select", "deepseek-v4-pro");
  await page.locator("label:has-text('深度思考') input").check();
  await page.locator("label:has-text('联网搜索') input").check();
  await page.fill("textarea", "容器内的思考与联网搜索");
  await page.click('button:has-text("发送")');
  await page.waitForSelector(".citations", { timeout: 30000 });
  await page.waitForFunction(() => !document.body.innerText.includes("正在生成"), {
    timeout: 30000,
  });
  const thinking = await page.locator(".thinking-body").first().isVisible();
  const sources = await page.locator(".citations ol li").count();
  const role = await page.locator(".row.assistant .role").last().innerText();
  check(
    "容器内深度思考、联网搜索与模型切换",
    thinking && sources >= 2 && role.includes("deepseek-v4-pro"),
    `思考=${thinking} 来源=${sources} 模型=${role}`,
  );
  await page.screenshot({ path: `${SHOTS}07-docker-thinking-search.png` });

  // 刷新后登录态与历史仍在（数据落在 MySQL 容器）
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector(".sidebar", { timeout: 20000 });
  const convs = await page.locator(".conversation-title").allInnerTexts();
  check(
    "刷新后登录态与会话历史仍在（已持久化到 MySQL 容器）",
    convs.length >= 1 && convs[0].includes("关于「"),
    JSON.stringify(convs),
  );
} catch (err) {
  check("执行过程未抛出异常", false, String(err).slice(0, 300));
  await page.screenshot({ path: `${SHOTS}debug-docker-failure.png` }).catch(() => {});
}

check("浏览器控制台无报错", consoleErrors.length === 0, consoleErrors.join(" | "));
check("无 4xx/5xx 请求", failedRequests.length === 0, failedRequests.join(" | "));

const failed = results.filter((r) => !r.ok);
console.log(`\n合计 ${results.length} 项，失败 ${failed.length} 项`);
await browser.close();
process.exit(failed.length === 0 ? 0 : 1);
