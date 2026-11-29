// The Remote UI (src/web_ui.html) against the plugin it drives: every parameter
// the plugin serves is on the panel with the same kind, range, default and
// options, the six sections hold the pages' knobs in the Move's order, and the
// preset list matches the browser.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const tool = join(root, "build", "tenebrae_tool");
let fails = 0;
const ok = (c, msg) => { console.log((c ? "ok   " : "FAIL ") + msg); if (!c) fails++; };

const html = readFileSync(join(root, "src", "web_ui.html"), "utf8");
const grab = (name) => {
  const m = new RegExp("const " + name + " = (\\[|\\{)").exec(html);
  if (!m) throw new Error("no " + name + " in web_ui.html");
  let depth = 0, i = m.index + m[0].length - 1;
  for (let j = i; j < html.length; j++) {
    if ("[{".includes(html[j])) depth++;
    else if ("]}".includes(html[j]) && --depth === 0) return html.slice(i, j + 1);
  }
};
const page = vm.runInNewContext(`const F="f",B="b",E="e"; ({SPEC:${grab("SPEC")}, PAGES:${grab("PAGES")}, RND_KEYS:${grab("RND_KEYS")}})`);

const served = JSON.parse(execFileSync(tool, ["json", "chain_params"], { encoding: "utf8" })).filter((p) => p.type !== "canvas");
const keys = new Set(served.map((p) => p.key));
for (const p of served) {
  const s = page.SPEC[p.key];
  if (!s) { ok(false, `${p.key} is on the panel`); continue; }
  if (p.type === "enum") {
    ok(s.t === "e" && JSON.stringify(s.opts) === JSON.stringify(p.options) && s.def === p.default, `${p.key}: enum, same options and default`);
  } else {
    ok(s.t === (p.min < 0 ? "b" : "f") && Math.abs(s.def - p.default) < 1e-6, `${p.key}: ${p.min < 0 ? "bipolar" : "0..1"}, default ${p.default}`);
  }
}
ok(Object.keys(page.SPEC).every((k) => keys.has(k)), "the panel has no key the plugin does not serve");

const hier = JSON.parse(execFileSync(tool, ["json", "ui_hierarchy"], { encoding: "utf8" }));
const levels = hier.levels.root.params.map((p) => p.level).filter((l) => l !== "random");
ok(levels.length === page.PAGES.length, "a section per knob page");
levels.forEach((l, i) => {
  const want = hier.levels[l].knobs, got = page.PAGES[i].keys.map((k) => k[0]);
  ok(JSON.stringify(want) === JSON.stringify(got), `${page.PAGES[i].title}: the knobs in the Move's order`);
});
ok(JSON.stringify(hier.levels.random.knobs) === JSON.stringify(page.RND_KEYS.map((k) => k[0])), "Random: the range knobs in the Move's order");

const list = execFileSync(tool, ["list"], { encoding: "utf8" }).trim().split("\n").map((l) => l.split("\t")[2]);
const shipped = JSON.parse(readFileSync(join(root, "src", "presets.json"), "utf8"));
ok(JSON.stringify(list) === JSON.stringify(shipped), `presets.json is the browser (${shipped.length} presets)`);
ok(new Set(shipped).size === shipped.length, "preset names are unique (the panel finds the position by name)");

if (fails) { console.log(`${fails} failure(s)`); process.exit(1); }
console.log("web_ui: all ok");
