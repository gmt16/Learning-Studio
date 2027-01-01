import fs from "node:fs";
import { parseArgs } from "node:util";
import { cleanup } from "./cleanup.mjs";
import { start, open } from "./course.mjs";
import { status } from "./status.mjs";
import { library } from "./library.mjs";
import { adopt, identity } from "./brand.mjs";
import { prepare, stage } from "./author.mjs";
import { reconcile } from "./voice.mjs";
import { root } from "./media.mjs";
import { ensure } from "../../next-lesson/scripts/io.mjs";
process.chdir(root);
const commands = [
  "start",
  "revise",
  "library",
  "adopt",
  "brand",
  "reconcile",
  "sample-estimate",
  "sample-narrate",
  "sample",
  "accept-profile",
  "estimate",
  "narrate",
  "compose",
  "preview",
  "render",
  "deliver",
  "approve",
  "cleanup",
  "status",
];
async function run() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      checklist: { type: "string" },
      chat: { type: "string" },
      plan: { type: "string" },
      from: { type: "string" },
      retry: { type: "boolean" },
      "dry-run": { type: "boolean" },
      prepare: { type: "boolean" },
      finish: { type: "boolean" },
      status: { type: "boolean" },
    },
  });
  const { checklist, chat, plan, from, retry } = values;
  const modes = ["prepare", "finish", "status"].filter((key) => values[key]);
  ensure(
    modes.length <= 1,
    "Choose only one of --prepare, --finish or --status",
  );
  const mode = modes[0];
  if (mode && !commands.includes(positionals[0])) positionals.unshift("start");
  const [cmd, course, id] = positionals;
  ensure(commands.includes(cmd), "Unknown command");
  ensure(
    course && positionals.length <= 3,
    "Specify one course and optional lesson ID",
  );
  ensure(!values["dry-run"] || cmd === "cleanup", "Unexpected --dry-run");
  ensure(
    !retry || ["narrate", "sample-narrate"].includes(cmd),
    "Unexpected --retry",
  );
  if (mode === "status" || cmd === "status") {
    ensure(
      (!mode || mode === "status") &&
        ["start", "status"].includes(cmd) &&
        !plan &&
        !from,
      "Status is read-only",
    );
    return status(course, { id, checklist });
  }
  if (cmd === "cleanup") {
    ensure(!mode && !plan && !from, "Unexpected cleanup arguments");
    return cleanup(course, {
      id,
      checklist,
      chat,
      dryRun: values["dry-run"] ?? false,
    });
  }
  if (mode === "prepare") {
    ensure(
      ["start", "library", "adopt", "brand", "estimate", "revise"].includes(
        cmd,
      ),
      "Only offline preparation is allowed with --prepare",
    );
    delete process.env.ELEVENLABS_API_KEY;
  }
  if (mode === "finish")
    ensure(
      !["adopt", "revise", "approve"].includes(cmd),
      "Finish requires existing work",
    );
  if (cmd === "library") return library(open(course, checklist));
  if (mode && cmd !== "start")
    ensure(id || /\.html?$/i.test(course), "Repeat the lesson ID or HTML");
  const c = start(course, {
    id,
    mode,
    checklist,
    chat,
    revise: cmd === "revise",
  });
  if (!c.record || ["start", "revise"].includes(cmd)) return c.summary || c;
  const lock = c.file("run.lock");
  const fd = fs.openSync(lock, "wx");
  try {
    fs.writeFileSync(fd, String(process.pid));
    if (cmd === "adopt") return adopt(c, from);
    if (cmd === "brand") return { previewKey: identity(c).previewKey };
    if (cmd === "reconcile") return reconcile(c, c.read("resolution.json"));
    if (cmd.startsWith("sample") || cmd === "accept-profile") {
      const { profileSample } = await import("./trial.mjs");
      return await profileSample(c, cmd, plan, retry);
    }
    const priorInputs = c.record.inputs;
    const a = await prepare(
      c,
      mode === "prepare" ? "prepare" : cmd,
      plan,
      retry,
    );
    if (cmd === "estimate" && mode === "finish")
      return { ...a, inputsChanged: priorInputs !== c.record.inputs };
    if (["estimate", "narrate"].includes(cmd)) return a.summary || a;
    delete process.env.ELEVENLABS_API_KEY;
    const { produce } = await import("./production.mjs");
    const result = await produce(c, a, cmd, plan);
    if (cmd === "deliver" && result.status === "delivered")
      result.cleanup =
        "After reporting the delivery, offer cleanup. Preview with cleanup --dry-run and wait for explicit consent.";
    return result;
  } catch (e) {
    stage(c, "blocked", {
      resume: mode === "prepare" ? "prepare" : cmd,
      error: e.message.slice(0, 300),
    });
    throw e;
  } finally {
    fs.closeSync(fd);
    fs.unlinkSync(lock);
  }
}
try {
  console.log(JSON.stringify(await run()));
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
