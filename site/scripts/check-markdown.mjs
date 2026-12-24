/**
 * 核对 Markdown 渲染器的安全边界：发布说明来自网络，里面的 HTML 和可疑链接不能变成页面元素。
 *
 * 用的是刚构建出来的服务端产物，和页面跑的是同一份代码，所以排在 `vite build --ssr` 之后。
 */
import assert from "node:assert/strict";
import { renderMarkdown } from "../dist-ssr/entry-server.js";

const hostile = `# 标题

<script>alert(1)</script>

正文 <img src=x onerror=alert(1)> 和 <b>标签</b>

[一](javascript:alert(1)) [二](JaVaScRiPt:alert(1)) [三](data:text/html,x) [四](java&#115;cript:alert(1))

![图](javascript:alert(1)) ![x"><img src=y onerror=1>](https://example.com/a.png "t\\"onload=1")
`;
const { title, html } = renderMarkdown(hostile);
const tags = [...html.matchAll(/<\/?([a-z][a-z0-9]*)([^>]*)>/gi)];

assert.equal(title, "标题");
assert.deepEqual([...new Set(tags.map(([, name]) => name))].sort(), ["a", "img", "p"], `出现了不该有的元素：${html}`);
for (const [tag, , attributes] of tags) {
  for (const [, name, value] of attributes.matchAll(/([\w-]+)="([^"]*)"/g)) {
    assert.ok(["href", "src", "alt", "title", "loading"].includes(name), `出现了不该有的属性：${tag}`);
    if (name !== "href" && name !== "src") continue;
    // 和浏览器一样先还原转义、再解析网址，看它到底会打开什么
    const address = value.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&amp;/g, "&");
    assert.equal(new URL(address, "https://site.example").protocol, "https:", `可疑地址没有拦住：${tag}`);
  }
}
assert.ok(html.includes("&lt;script&gt;"), "原文里的标签应当显示成文字");

const safe = renderMarkdown("[站内](/zh/docs) [站外](https://example.com/?a=1&b=2) [锚点](#x) [邮件](mailto:a@example.com)").html;
assert.equal(safe.match(/<a /g)?.length, 4, `正常链接被误伤：${safe}`);
assert.ok(safe.includes('href="https://example.com/?a=1&amp;b=2" target="_blank" rel="noopener noreferrer"'), safe);

const cell = renderMarkdown("| 字段 |\n| --- |\n| `env.CLAUDE_CODE_X` `mcp__a_b` `C:\\a\\b` `<i>_x</i>` |").html;
for (const code of ["env.CLAUDE_<wbr>CODE_<wbr>X", "mcp__<wbr>a_<wbr>b", "C:\\a\\<wbr>b", "&lt;i&gt;_x&lt;/i&gt;"]) {
  assert.ok(cell.includes(`<code>${code}</code>`), `表格里的代码没有标出换行的位置：${cell}`);
}

console.log("[markdown] 原文里的标签和可疑链接都变成了普通文字，正常链接可用，表格里的长代码能换行");
