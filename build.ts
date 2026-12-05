/** Bundle src/main.ts into one classic script and prepend the userscript header: dist/justgo-badminton-fill.user.js */

import pkg from "./package.json";

const repo = pkg.repository.url.replace(/^git\+/, "").replace(/\.git$/, "");
const download = `${repo}/releases/latest/download/justgo-badminton-fill.user.js`;

const header = `// ==UserScript==
// @name         JustGo badminton league fill
// @namespace    ${repo}
// @version      ${pkg.version}
// @description  ${pkg.description}
// @author       ${pkg.author}
// @license      ${pkg.license}
// @homepageURL  ${repo}
// @match        https://badmintonengland.justgo.com/*
// @grant        none
// @inject-into  page
// @run-at       document-idle
// @updateURL    ${download}
// @downloadURL  ${download}
// ==/UserScript==
`;

const result = await Bun.build({ entrypoints: ["src/main.ts"], target: "browser", format: "iife", minify: false });
if (!result.success) {
  for (const message of result.logs) console.error(message);
  process.exit(1);
}
const code = await result.outputs[0]?.text();
await Bun.write("dist/justgo-badminton-fill.user.js", `${header}\n${code}`);
console.log(`built dist/justgo-badminton-fill.user.js ${pkg.version}`);
