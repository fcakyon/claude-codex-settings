import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { relative, resolve } from "node:path";
import { parse } from "parse5";

const siteRoot = resolve(import.meta.dirname, "..");
const root = resolve(siteRoot, "..");
const output = resolve(siteRoot, "dist");
const read = (path) => readFileSync(path, "utf8");
const nodes = (node) => [node, ...(node.childNodes || []).flatMap(nodes)];
const parseFile = (path) => parse(read(resolve(output, path)));
const attr = (node, name) => node?.attrs?.find((attribute) => attribute.name === name)?.value;
const text = (node) => (node.nodeName === "#text" ? node.value : (node.childNodes || []).map(text).join(""));
const meta = (list, name) =>
  list.find((node) => node.tagName === "meta" && (attr(node, "name") || attr(node, "property")) === name);
const links = (list) => new Set(list.filter((node) => node.tagName === "a").map((node) => attr(node, "href")));

const checkHeadMeta = (tree, label) => {
  const html = tree.childNodes?.find((node) => node.tagName === "html");
  assert.ok(html, `${label}: missing <html> root`);
  const head = html.childNodes?.find((node) => node.tagName === "head");
  assert.ok(head, `${label}: missing <head> element`);
  const body = html.childNodes?.find((node) => node.tagName === "body");
  assert.ok(body, `${label}: missing <body> element`);
  const headNodes = nodes(head);
  const titleNode = headNodes.find((node) => node.tagName === "title");
  assert.ok(titleNode, `${label}: missing <title> in <head>`);
  const title = text(titleNode);
  const description = attr(meta(headNodes, "description"), "content");
  assert.ok(typeof description === "string", `${label}: missing <meta name="description"> in <head>`);
  const lang = (attr(html, "lang") || "en").toLowerCase().split("-")[0];
  const minDescription = lang === "en" ? 90 : 20;
  assert.ok(title.length >= 20 && title.length <= 60, `${label}: title must be 20–60 characters (got ${title.length})`);
  assert.ok(
    description.length >= minDescription && description.length <= 120,
    `${label}: description must be ${minDescription}–120 characters (got ${description.length})`,
  );
  const ogAlt = attr(meta(headNodes, "og:image:alt"), "content");
  const twitterAlt = attr(meta(headNodes, "twitter:image:alt"), "content");
  assert.ok(ogAlt && ogAlt.length <= 420, `${label}: og:image:alt must be 1–420 characters in <head>`);
  assert.equal(twitterAlt, ogAlt, `${label}: twitter:image:alt matches og:image:alt in <head>`);
  return { title, description, headNodes, body };
};

const sitemapLocs = (xml, label) => {
  const urls = [...xml.matchAll(/<loc\b[^>]*>([^<]+)<\/loc>/g)].map((match) => new URL(match[1].trim()));
  assert.ok(urls.length > 0, `${label}: sitemap must list at least one <loc>`);
  if (process.env.GITHUB_ACTIONS && xml.includes("<urlset")) {
    const dates = [...xml.matchAll(/<lastmod>([0-9]{4}-[0-9]{2}-[0-9]{2})<\/lastmod>/g)]
    assert.equal(dates.length, urls.length, `${label}: every page needs a Git date in the full-history build`)
    for (const [, day] of dates) assert.equal(new Date(day).toISOString().slice(0, 10), day)
  }
  return urls;
};
const fileForPath = (pathname) => `${pathname.replace(/^\//, "")}index.html`;

const builtFiles = readdirSync(output, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name === "index.html")
  .map((entry) => relative(output, resolve(entry.parentPath, entry.name)).replaceAll("\\", "/"))
  .sort();
assert.ok(builtFiles.length > 0, "dist must contain built HTML pages");

const rootSitemap = read(resolve(output, "sitemap.xml"));
const rootUrls = sitemapLocs(rootSitemap, "sitemap.xml");
const siteUrl = new URL(rootUrls[0].origin);
const sitemapSets = new Map();
const sitemapFiles = (
  rootSitemap.includes("<sitemapindex")
    ? rootUrls.flatMap(({ pathname }) => {
        const subPaths = sitemapLocs(read(resolve(output, pathname.replace(/^\//, ""))), pathname).map((url) => url.pathname);
        const group = pathname.match(/^\/sitemaps\/([^.]+)\.xml$/)?.[1];
        if (group) sitemapSets.set(group, new Set(subPaths));
        return subPaths;
      })
    : rootUrls.map((url) => url.pathname)
)
  .map(fileForPath)
  .sort();
assert.deepEqual(sitemapFiles, builtFiles, "sitemaps cover every built HTML page");

const catalog = JSON.parse(read(resolve(siteRoot, "src/lib/catalog-seo.json")));
const reference = read(resolve(output, "llms-full.txt"))
for (const [key, skill] of Object.entries(catalog.skills)) {
  for (const { prompt, outcome, demo } of skill.examples) {
    assert.ok(reference.includes(prompt) && reference.includes(outcome), `${key}: example in llms-full.txt`)
    if (demo) assert.ok(reference.includes(demo), `${key}: recording in llms-full.txt`)
  }
}

if (process.env.SITE_VARIANT === "plugins") {
  for (const file of builtFiles) checkHeadMeta(parseFile(file), file);
  console.log(`Verified ${builtFiles.length} plugins-site pages: metadata bounds, head tags and sitemap parity.`);
  process.exit(0);
}

const hubs = {};
const checkedFiles = new Set();
for (const group of ["plugins", "skills"]) {
  const file = `${group}/index.html`;
  checkedFiles.add(file);
  const { body } = checkHeadMeta(parseFile(file), file);
  hubs[group] = links(nodes(body));
}
const marketplace = JSON.parse(read(resolve(root, ".claude-plugin/marketplace.json")));
const sourceKeys = { plugins: [], skills: [] };
const titles = new Set();
const descriptions = new Set();

const checkPage = (path, name, group) => {
  const file = fileForPath(path);
  checkedFiles.add(file);
  const { title, description, headNodes, body } = checkHeadMeta(parseFile(file), path);
  const page = nodes(body);
  const canonical = new URL(path, siteUrl).href;
  assert.ok(!titles.has(title), `${path}: duplicate title`);
  assert.ok(!descriptions.has(description), `${path}: duplicate description`);
  titles.add(title);
  descriptions.add(description);
  assert.equal(page.filter((node) => node.tagName === "h1").length, 1, `${path}: one main heading`);
  assert.equal(text(page.find((node) => node.tagName === "h1")), title, `${path}: heading matches title`);
  assert.equal(attr(headNodes.find((node) => attr(node, "rel") === "canonical"), "href"), canonical);
  for (const tag of ["og:title", "twitter:title"]) assert.equal(attr(meta(headNodes, tag), "content"), title);
  for (const tag of ["og:description", "twitter:description"]) assert.equal(attr(meta(headNodes, tag), "content"), description);
  assert.ok(attr(meta(headNodes, "robots"), "content")?.startsWith("index,follow"), `${path}: indexable`);
  const schema = headNodes
    .filter((node) => node.tagName === "script" && attr(node, "type") === "application/ld+json")
    .flatMap((node) => JSON.parse(text(node))["@graph"] || []);
  assert.ok(schema.some((item) => item["@type"] === "BreadcrumbList"), `${path}: breadcrumbs`);
  assert.ok(
    schema.some((item) => item["@type"] === "SoftwareSourceCode" && item.name === name && item.description === description),
    `${path}: page schema`,
  );
  assert.ok(hubs[group].has(path), `${path}: linked from hub`);
  assert.ok(sitemapSets.get(group)?.has(path), `${path}: listed in sitemap`);
  const tabs = page.filter((node) => attr(node, "role") === "tab");
  const panels = page.filter((node) => attr(node, "role") === "tabpanel");
  assert.ok(tabs.length > 0 && tabs.length === panels.length, `${path}: installation choices have matching panels`);
  assert.equal(tabs.filter((node) => attr(node, "aria-selected") === "true").length, 1, `${path}: one selected installation choice`);
  assert.equal(panels.filter((node) => attr(node, "hidden") === undefined).length, 1, `${path}: one visible installation panel`);
  for (const tab of tabs) assert.ok(panels.some((panel) => attr(panel, "id") === attr(tab, "aria-controls")), `${path}: installation panel exists`);
  const claudePanel = panels.find((node) => attr(node, "id") === "claude-code");
  const pluginName = path.split("/")[2];
  if (catalog.plugins[pluginName].claudeCode === false) {
    assert.equal(claudePanel, undefined, `${path}: Claude Code install panel is omitted`);
    const codexPanel = panels.find((node) => attr(node, "id") === "codex");
    assert.ok(codexPanel && text(codexPanel).includes(`codex plugin add ${pluginName}@claude-settings`), `${path}: Codex installer targets the parent plugin`);
  } else {
    assert.ok(claudePanel && text(claudePanel).includes(`claude plugin install ${pluginName}@claude-settings`), `${path}: Claude Code installer targets the parent plugin`);
  }
  const badge = page.find((node) => attr(node, "class") === "download-count");
  assert.match(text(badge), /[\d,]+\s*downloads/, `${path}: GitHub download count`);
  return { links: links(page), copy: text(body) }
};

for (const plugin of marketplace.plugins) {
  const path = `/plugins/${plugin.name}/`;
  const pluginPage = checkPage(path, plugin.name, "plugins");
  sourceKeys.plugins.push(plugin.name);
  if (typeof plugin.source !== "string") continue;
  const pluginDirectory = resolve(root, plugin.source);
  const directory = resolve(pluginDirectory, "skills");
  const skillDirectories = readdirSync(pluginDirectory).includes("skills") ? readdirSync(directory, { withFileTypes: true }) : [];
  for (const entry of skillDirectories.filter((entry) => entry.isDirectory())) {
    if (!readdirSync(resolve(directory, entry.name)).includes("SKILL.md")) continue;
    const skillPath = `${path}skills/${entry.name}/`;
    const skillPage = checkPage(skillPath, entry.name, "skills");
    const key = `${plugin.name}/${entry.name}`;
    assert.ok(pluginPage.links.has(skillPath) && skillPage.links.has(path), `${skillPath}: linked to and from parent plugin`);
    for (const [index, { prompt, outcome, demo }] of catalog.skills[key].examples.entries()) {
      for (const page of index ? [skillPage] : [skillPage, pluginPage]) {
        assert.ok(page.copy.includes(prompt) && page.copy.includes(outcome), `${key}: rendered example`)
        if (demo) assert.ok(page.links.has(demo), `${key}: linked recording`)
      }
    }
    const related = catalog.skills[key].related;
    assert.ok(related.length > 0 && new Set(related).size === related.length, `${skillPath}: distinct related skills`);
    for (const target of related) {
      assert.ok(catalog.skills[target] && target !== key, `${skillPath}: valid related skill ${target}`);
      assert.ok(skillPage.links.has(`/plugins/${target.replace("/", "/skills/")}/`), `${skillPath}: contextual link to ${target}`);
    }
    sourceKeys.skills.push(key);
  }
}
for (const group of ["plugins", "skills"]) {
  assert.deepEqual(Object.keys(catalog[group]).sort(), sourceKeys[group].sort(), `${group} metadata matches the source inventory`);
}
for (const file of builtFiles.filter((file) => !checkedFiles.has(file))) checkHeadMeta(parseFile(file), file);
console.log(
  `Verified ${sourceKeys.plugins.length} plugin, ${sourceKeys.skills.length} skill, and ${builtFiles.length - sourceKeys.plugins.length - sourceKeys.skills.length} other pages: unique metadata, headings, social tags, canonical URLs, schema, contextual links and sitemaps.`,
);
