import { ensureBrowser } from "@remotion/renderer";
import { tools, root } from "./media.mjs";
import { execFileSync } from "node:child_process";
process.chdir(root);
delete process.env.ELEVENLABS_API_KEY;
const browser = await ensureBrowser({ logLevel: "error" });
if (!browser.path) throw Error("Browser missing");
console.log({
  browser: execFileSync(browser.path, ["--version"], {
    windowsHide: true,
    encoding: "utf8",
  }).trim(),
  tools: tools(),
});
