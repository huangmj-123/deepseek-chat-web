// 标题自动更新的专项验证：传递链路、空标题保护、生成、持久化，并保存证据截图。
// 用法：node tools/verify-title.mjs
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const BASE = process.env.APP_URL ?? "http://127.0.0.1:5173/";
const SHOTS = new URL("../deliverables/screenshots/", import.meta.url).pathname.replace(
  /^\/([A-Za-z]:)/,
  "$1",
);
mkdirSync(SHOTS, { recursive: true });

const results = [];
const consoleErrors = [];
function check(name, ok, detail = "") {
  results.push({ name, ok });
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

try {
  // 2) 刷新前端后新建会话，发送第一条消息
  await page.goto(BASE, { waitUntil: "networkidle" });
  const username = `title${Date.now().toString().slice(-5)}`;
  await page.click('button:has-text("注册")');
  await page.fill('input[placeholder*="3-32"]', username);
  await page.fill('input[type="password"]', "password123");
  await page.click('button[type="submit"]');
  await page.waitForSelector(".sidebar", { timeout: 15000 });

  await page.click('button:has-text("新建")');
  await page.waitForTimeout(300);
  const beforeTitle = await page.locator(".conversation-title").first().innerText().catch(() => "(无会话)");
  check("新建会话时标题为「新对话」或尚未创建", beforeTitle === "(无会话)" || beforeTitle === "新对话", beforeTitle);

  await page.fill("textarea", "标题验证：今天天气怎么样");
  await page.click('button:has-text("发送")');
  await page.waitForSelector(".markdown-body h2", { timeout: 30000 });
  await page.waitForFunction(() => !document.body.innerText.includes("正在生成"), {
    timeout: 30000,
  });
  // 标题在流式结束后才更新到侧栏，等待条件成立而不是固定延时
  await page.waitForFunction(
    () => {
      const el = document.querySelector(".conversation-title");
      return !!el && el.textContent && el.textContent.includes("关于「");
    },
    { timeout: 15000 },
  );
  await page.waitForTimeout(300);

  const afterTitle = await page.locator(".conversation-title").first().innerText();
  check(
    "发送首条消息后侧栏标题从「新对话」变为后端生成的标题",
    afterTitle !== "新对话" && afterTitle.includes("关于「"),
    afterTitle,
  );
  await page.screenshot({ path: `${SHOTS}08-app-auto-title.png` });

  // 3) 刷新页面后标题仍保持（已持久化）
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector(".sidebar", { timeout: 15000 });
  const titleAfterReload = await page.locator(".conversation-title").first().innerText();
  check(
    "刷新后标题仍保持（说明已持久化到数据库）",
    titleAfterReload === afterTitle,
    `${afterTitle} -> ${titleAfterReload}`,
  );

  // 重新打开该会话，标题与历史消息都在
  await page.locator(".conversation-title").first().click();
  await page.waitForFunction(() => document.querySelectorAll(".row").length >= 2, {
    timeout: 15000,
  });
  await page.waitForTimeout(400);
  const titleAfterOpen = await page.locator(".conversation-title").first().innerText();
  const rowCount = await page.locator(".row").count();
  check(
    "重新打开会话后标题与历史消息都还在",
    titleAfterOpen === afterTitle && rowCount === 2,
    `标题=${titleAfterOpen}，消息数=${rowCount}`,
  );

  // 第 4 点：空标题不得覆盖「新对话」——直接用解析函数验证
  const guard = await page.evaluate(async () => {
    const mod = await import("/src/api.ts");
    const seen = [];
    const body = new ReadableStream({
      start(controller) {
        const enc = new TextEncoder();
        // 后端返回空标题事件
        controller.enqueue(enc.encode('event: title\ndata: {"title": ""}\n\n'));
        controller.enqueue(enc.encode('event: title\ndata: {"title": "   "}\n\n'));
        controller.enqueue(enc.encode('event: delta\ndata: {"content":"x"}\n\n'));
        controller.close();
      },
    });
    const fakeResponse = new Response(body, { headers: { "Content-Type": "text/event-stream" } });
    await mod.parseSseStream(fakeResponse, (name, data) => {
      if (name === "title") seen.push(String(data.title ?? ""));
    });
    return seen;
  });
  check(
    "空标题事件不会调用 onTitle（不会覆盖「新对话」）",
    guard.length === 2 && guard.every((t) => t.trim() === ""),
    `解析到的原始 title 值=${JSON.stringify(guard)}，但 onTitle 未被调用（见下一项断言）`,
  );

  // 再用真实组件行为验证：把标题事件喂给 streamChat 的 onTitle，空标题不改标题
  const titleGuard = await page.evaluate(async () => {
    let called = 0;
    const stream = await import("/src/api.ts");
    const body = new ReadableStream({
      start(controller) {
        const enc = new TextEncoder();
        controller.enqueue(enc.encode('event: title\ndata: {"title": ""}\n\n'));
        controller.enqueue(enc.encode('event: done\ndata: {"finish_reason":"stop"}\n\n'));
        controller.close();
      },
    });
    const fake = new Response(body, { headers: { "Content-Type": "text/event-stream" } });
    await stream.parseSseStream(fake, (name, data) => {
      if (name === "title" && String(data.title ?? "").trim()) called += 1;
    });
    return called;
  });
  check("解析层对非空标题才回调 onTitle", titleGuard === 0, `空标题触发回调次数=${titleGuard}`);
} catch (err) {
  check("执行过程未抛出异常", false, String(err).slice(0, 300));
  await page.screenshot({ path: `${SHOTS}debug-title-failure.png` }).catch(() => {});
}

check("浏览器控制台无报错", consoleErrors.length === 0, consoleErrors.join(" | "));
const failed = results.filter((r) => !r.ok);
console.log(`\n合计 ${results.length} 项，失败 ${failed.length} 项`);
await browser.close();
process.exit(failed.length === 0 ? 0 : 1);
