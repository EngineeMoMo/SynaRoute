/**
 * 检查官网词条：代码里用到的都有、两种语言都有、没有多余的，文档标题和词条里的标题一致。
 *
 * 词条键必须能从源码里直接看出来，所以约定三种写法：
 * - `t("key")`、`t(条件 ? "a" : "b")`，以及固定前缀的模板 `t(`platform.${id}.name`)`；
 * - 名字以 labelKey、titleKey 等结尾的字段，值就是完整的键；
 * - `i18nPrefix: "rules.broken"`，按 SUFFIXES 展开成 rules.broken.name / .effect / .back。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const siteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** 前缀的第一段决定它下面有哪些词条。 */
const SUFFIXES = {
  data: ["name", "desc"],
  docs: ["title", "desc"],
  features: ["name", "desc"],
  more: ["name", "desc"],
  privacy: ["title", "seoDesc"],
  rules: ["name", "effect", "back"],
  screens: ["title", "desc"],
  steps: ["title", "desc"],
  terms: ["title", "seoDesc"],
};

const KEY_FIELD = /^(label|title|question|answer|role|code)Key$/;

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** @returns {string[]} 问题清单，空数组表示没有问题 */
export function checkTranslations(sources, dictionaries) {
  const references = new Set();
  const patterns = new Map();
  const errors = [];

  const collect = (node, filename) => {
    if (!node) return;
    if (ts.isParenthesizedExpression(node)) return collect(node.expression, filename);
    if (ts.isConditionalExpression(node)) {
      collect(node.whenTrue, filename);
      collect(node.whenFalse, filename);
    } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      references.add(node.text);
    } else if (ts.isTemplateExpression(node) && node.head.text) {
      // 以变量开头的模板（`${i18nPrefix}.desc`）由 i18nPrefix 那条规则覆盖
      const text = [node.head.text, ...node.templateSpans.map((span) => span.literal.text)];
      patterns.set(text.join("*"), new RegExp(`^${text.map(escapeRegExp).join("[^.]+")}$`));
    }
  };

  for (const [filename, source] of Object.entries(sources)) {
    const tree = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (node) => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "t") {
        collect(node.arguments[0], filename);
      }
      if (ts.isPropertyAssignment(node) && ts.isStringLiteral(node.initializer)) {
        const name = node.name.getText(tree).replace(/["']/g, "");
        const value = node.initializer.text;
        if (KEY_FIELD.test(name)) references.add(value);
        if (name === "i18nPrefix") {
          const endings = SUFFIXES[value.split(".")[0]];
          if (!endings) errors.push(`${filename}: unhandled translation prefix ${value}`);
          for (const ending of endings ?? []) references.add(`${value}.${ending}`);
        }
        if (filename.endsWith("platforms.ts") && name === "id") {
          for (const ending of ["name", "requires", "package"]) references.add(`platform.${value}.${ending}`);
          references.add(`hero.download.${value}`);
          references.add(`hero.others.${value}`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(tree);
  }

  const allKeys = new Set(Object.values(dictionaries).flatMap((dictionary) => Object.keys(dictionary)));
  for (const key of [...references, ...allKeys]) {
    for (const [language, dictionary] of Object.entries(dictionaries)) {
      if (!Object.hasOwn(dictionary, key) || !dictionary[key]?.trim()) errors.push(`${language}: missing ${key}`);
    }
  }
  for (const [text, pattern] of patterns) {
    if (![...allKeys].some((key) => pattern.test(key))) errors.push(`no key matches ${text}`);
  }
  for (const key of allKeys) {
    if (!references.has(key) && ![...patterns.values()].some((pattern) => pattern.test(key))) errors.push(`unused ${key}`);
  }
  return [...new Set(errors)];
}

function collectSources(directory) {
  return Object.fromEntries(
    fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
      const filename = path.join(directory, entry.name);
      if (entry.isDirectory()) return Object.entries(collectSources(filename));
      return /\.tsx?$/.test(filename) ? [[filename, fs.readFileSync(filename, "utf8")]] : [];
    }),
  );
}

/** 读出一种语言的词条，返回 { 键: 文案 }。 */
export function readDictionary(language) {
  const source = fs.readFileSync(path.join(siteRoot, "src/i18n", `${language}.ts`), "utf8");
  const tree = ts.createSourceFile(`${language}.ts`, source, ts.ScriptTarget.Latest, true);
  const dictionary = {};
  const textValue = (node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      return textValue(node.left) + textValue(node.right);
    }
    throw new Error(`${language}: unsupported dictionary value ${node.getText(tree)}`);
  };
  const visit = (node) => {
    if (ts.isPropertyAssignment(node) && ts.isStringLiteral(node.name)) {
      dictionary[node.name.text] = textValue(node.initializer);
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return dictionary;
}

/**
 * 每篇文档第一行的 `# 标题` 要和词条里的标题一致。
 *
 * 页面显示的是词条，第一行会被去掉，所以两边写得不一样时没人看得出来，
 * 直到有人在 GitHub 上直接打开这份文件。
 */
function checkDocumentTitles(dictionaries) {
  const errors = [];
  for (const [language, dictionary] of Object.entries(dictionaries)) {
    const directory = path.join(siteRoot, "src/content", language);
    for (const name of fs.readdirSync(directory).filter((file) => file.endsWith(".md"))) {
      const slug = name.slice(0, -3);
      const title = fs.readFileSync(path.join(directory, name), "utf8").match(/^# (.+?)\r?\n/)?.[1];
      const expected = dictionary[`docs.${slug}.title`] ?? dictionary[`${slug}.title`];
      if (title !== expected) errors.push(`${language}/${name}: heading "${title}" should be "${expected}"`);
    }
  }
  return errors;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dictionaries = { zh: readDictionary("zh"), en: readDictionary("en") };
  const errors = [
    ...checkTranslations(collectSources(path.join(siteRoot, "src")), dictionaries),
    ...checkDocumentTitles(dictionaries),
  ];
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exitCode = 1;
  } else console.log(`官网词条：${Object.keys(dictionaries.zh).length} 条，两种语言齐全，没有多余的`);
}
