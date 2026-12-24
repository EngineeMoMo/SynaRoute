/**
 * 每个版本的发布说明里都重复的固定文字，展示时去掉。
 *
 * 较早的版本都以「Download the installer…」开头、以「Already using SynaRoute?…」那一整段结尾，
 * 一页二十个版本就是同一段话重复二十遍，把「这个版本改了什么」挤在中间。
 * 那段提醒在下载页有一份完整的。原文不改，每个版本下面都有去 GitHub 的链接。
 */
const BOILERPLATE: RegExp[] = [
  /^[ \t]*Download the installer for your platform from the assets below\.[ \t]*$/gim,
  /(?:\n[ \t]*-{3,}[ \t]*)?\n[ \t]*\*\*Already using SynaRoute\?[\s\S]*$/i,
];

export function stripReleaseBoilerplate(body: string): string {
  return BOILERPLATE.reduce((text, pattern) => text.replace(pattern, ""), body.replace(/\r\n/g, "\n"))
    .replace(/^[ \t]*-{3,}[ \t]*$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
