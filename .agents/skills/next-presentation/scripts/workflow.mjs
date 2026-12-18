import fs from "node:fs";
import { parseArgs } from "node:util";
import { cleanup } from "./cleanup.mjs";
import { start, open } from "./course.mjs";
import { library } from "./library.mjs";
import { adopt, identity } from "./brand.mjs";
import { prepare, stage } from "./author.mjs";
import { reconcile } from "./voice.mjs";
import { root } from "./media.mjs";
import { ensure } from "../../next-lesson/scripts/io.mjs";
process.chdir(root);
const [cmd, course, ...args] = process.argv.slice(2);
function flag(name) {
  const i = args.indexOf("--" + name);
  if (i >= 0) return args.splice(i, 2)[1];
}
async function run() {
  if (cmd === "cleanup") {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        checklist: { type: "string" },
        chat: { type: "string" },
        "dry-run": { type: "boolean" },
      },
    });
    ensure(course && positionals.length <= 1, "Specify one course and lesson");
    return cleanup(course, {
      id: positionals[0],
      checklist: values.checklist,
      chat: values.chat,
      dryRun: values["dry-run"] ?? false,
    });
  }
  const checklist = flag("checklist"),
    chat = flag("chat"),
    plan = flag("plan"),
    from = flag("from");
  const retry = args.includes("--retry");
  if (retry) args.splice(args.indexOf("--retry"), 1);
  ensure(
    !retry || ["narrate", "sample-narrate"].includes(cmd),
    "Unexpected --retry",
  );
  ensure(args.length <= 1, "Unexpected arguments");
  if (cmd === "library") return library(open(course, checklist));
  ensure(
    [
      "start",
      "revise",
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
    ].includes(cmd),
    "Unknown command",
  );
  const c = start(course, {
    id: args[0],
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
    const a = await prepare(c, cmd, plan, retry);
    if (["estimate", "narrate"].includes(cmd)) return a.summary || a;
    delete process.env.ELEVENLABS_API_KEY;
    const { produce } = await import("./production.mjs");
    const result = await produce(c, a, cmd, plan);
    if (cmd === "deliver" && result.status === "delivered")
      result.cleanup =
        "After reporting the delivery, offer cleanup. Preview with cleanup --dry-run and wait for explicit consent.";
    return result;
  } catch (e) {
    stage(c, "blocked", { resume: cmd, error: e.message.slice(0, 300) });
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
