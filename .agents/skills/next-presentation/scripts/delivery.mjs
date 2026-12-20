import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { ensure, safeName } from "../../next-lesson/scripts/io.mjs";
import { hash } from "./media.mjs";
import { auditVideo, thumbnail, montage } from "./quality.mjs";
import { files, assertCurrent, valid } from "./course.mjs";
import { authored, stage } from "./author.mjs";
import { stamp } from "./timeline.mjs";
import { auditMotion, reportVersion } from "./motion-review.mjs";
export function navigation(source, urls) {
  return [
    ["previous", "left"],
    ["next", "right"],
  ]
    .filter(([k]) => source[k])
    .map(([k, side]) => {
      const { id, topic } = source[k];
      const url = Object.hasOwn(urls, id) ? urls[id] : null;
      ensure(
        !url ||
          /^https:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\/[^\s]+$/.test(
            url,
          ),
        "Invalid video URL for " + id,
      );
      const title =
        (k === "next" ? "Next" : "Previous") +
        " lesson — " +
        topic.replace(" - ", " · ");
      return {
        title,
        side,
        url,
        block: title + "\n" + (url || "{{" + k.toUpperCase() + "_LESSON_URL}}"),
      };
    });
}
export function documents(a, d, urls) {
  const { meta: m, source: s } = a;
  const nav = navigation(s, urls);
  const used = new Set(a.script.blocks.flatMap((b) => b.evidence));
  const refs = s.references.filter((r) => used.has(r.id));
  const list = refs.map((r) => "- [" + r.title + "](" + r.url + ")").join("\n");
  const chapter = d.chapters
    .map((r) => stamp(r.time) + " " + r.title)
    .join("\n");
  const desc = [
    m.description,
    "Learning objectives\n" +
      a.objectives.items.map((g) => "• " + g.goal).join("\n"),
    ...nav.filter((n) => n.url).map((n) => n.block),
    "Chapters\n" + chapter,
    refs.length
      ? "Further reading\n" +
        refs
          .slice(0, 4)
          .map((r) => r.title + " — " + r.url)
          .join("\n")
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  ensure(desc.length <= 5000, "Shorten the description");
  const youtube = `# Suggested title

${m.titles[0]}

## Alternatives

${m.titles
  .slice(1)
  .map((x) => "- " + x)
  .join("\n")}

## Public description

~~~text
${desc}
~~~

## Suggested pinned comment

${m.comment}

## Creator notes

Playlist suggestion — ${m.playlist}

Keywords — ${m.keywords.join(", ")}

${nav.length ? "Add video elements manually in YouTube Studio from " + d.endStart.toFixed(2) + " s to " + d.duration.toFixed(2) + " s. Keep captions clear below the two columns.\n\n" + nav.map((n) => "- " + n.side + " — " + n.block.replace("\n", " — ") + (n.url ? "" : " (URL pending, omitted from the public description. Add the link and end element when available.)")).join("\n") : "No neighboring lessons. No video elements requested."}

Watch the full cut on desktop and mobile. Check the separate English captions for overlap with the embedded captions. Confirm rights and all links before manual upload.
`;
  const references = `# ${s.topic}

${s.course.title} · ${s.course.version || "See individual sources"}

These sources support the lesson concepts and the illustrated examples. Simulation values are teaching examples. Product behavior may vary by release.

${list}

## Resources

${a.brand.config.attribution}

${a.catalog.items
  .filter((x) =>
    a.storyboard.scenes.some(
      (y) =>
        y.asset === x.id ||
        a.catalog.items
          .find((item) => item.id === y.asset)
          ?.objects?.includes(x.id),
    ),
  )
  .map(
    (x) =>
      "- " + x.meaning + " (" + x.id + ", v" + x.version + ") — " + x.license,
  )
  .join("\n")}
`;
  for (const text of [youtube, references])
    ensure(
      !/(?:\b[A-Z]:[\\/]|file:\/\/|\.work[\\/]|\/Users\/|\/home\/|xi-api-key|ELEVENLABS_API_KEY)/i.test(
        text,
      ),
      "Private path or credential marker",
    );
  return { "youtube.md": youtube, "references.md": references };
}
export function promote(c, candidate, delivery) {
  const { io, record } = c;
  const dest = io.local(delivery.path, io.local("Presentations"));
  const prior =
    record.delivery &&
    io.local(record.delivery.path, io.local("Presentations"));
  const backup = c.file("history/" + randomUUID());
  ensure(!fs.existsSync(dest) || dest === prior, "Unrelated package exists");
  if (prior && fs.existsSync(prior)) {
    ensure(
      fs.readdirSync(prior).every((x) => files.includes(x)),
      "Preserve unrelated files in old package",
    );
    fs.mkdirSync(path.dirname(backup), { recursive: true });
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const journal = {
    candidate: io.relative(candidate),
    backup: io.relative(backup),
    delivery,
    prior: prior && io.relative(prior),
  };
  c.write("promotion.json", journal);
  try {
    if (prior && fs.existsSync(prior)) fs.renameSync(prior, backup);
    fs.renameSync(candidate, dest);
    ensure(valid(c, delivery), "Promotion validation failed");
    stage(c, "delivered", { delivery, human: "pending", approval: null });
  } catch (e) {
    if (!fs.existsSync(candidate) && fs.existsSync(dest))
      fs.renameSync(dest, candidate);
    if (fs.existsSync(backup)) fs.renameSync(backup, prior);
    throw e;
  }
  fs.unlinkSync(c.file("promotion.json"));
}
export function recoverPromotion(c) {
  const journal = c.maybe(c.file("promotion.json"));
  if (!journal) return;
  const { io } = c;
  const dest = io.local(journal.delivery.path, io.local("Presentations"));
  const backup = io.local(journal.backup, c.file("history"));
  if (valid(c, journal.delivery)) {
    stage(c, "delivered", {
      delivery: journal.delivery,
      human: "pending",
      approval: null,
    });
  } else if (fs.existsSync(backup)) {
    ensure(c.record.delivery?.path === journal.prior, "Check previous package");
    const prior = io.local(journal.prior, io.local("Presentations"));
    ensure(
      !fs.existsSync(prior) &&
        !fs.existsSync(dest) &&
        valid(c, { ...c.record.delivery, path: journal.backup }),
      "Inspect interrupted promotion",
    );
    fs.renameSync(backup, prior);
  } else
    ensure(
      !fs.existsSync(dest) || valid(c, c.record.delivery),
      "Inspect incomplete package",
    );
  fs.unlinkSync(c.file("promotion.json"));
}
export async function deliver(
  c,
  a,
  { data: d, out, renderKey, previews, srt, transcript, cmd, plan },
) {
  recoverPromotion(c);
  const urls = c.maybe(c.p("urls.json")) || {};
  const docs = documents(a, d, urls);
  const fingerprint = hash([renderKey, a.fingerprint, docs, srt, transcript]);
  const prior = c.record.delivery;
  if (prior?.fingerprint === fingerprint && valid(c, prior)) {
    if (cmd === "approve") {
      ensure(plan === hash(prior.hashes), "Check delivered hashes");
      stage(c, "delivered", { human: "approved", approval: plan });
    } else if (c.record.stage !== "delivered") stage(c, "delivered");
    return {
      status: "delivered",
      reused: true,
      human: c.record.human,
      package: prior.path,
      digest: hash(prior.hashes),
    };
  }
  ensure(cmd === "deliver", "No matching delivery");
  const candidate = c.file("candidates/" + fingerprint.slice(0, 20));
  fs.mkdirSync(candidate, { recursive: true });
  const target = (name) => c.io.local(path.join(candidate, name), candidate);
  const report = c.maybe(c.file("validation.json"));
  const videoHash = c.io.digest(out);
  const audit =
    report?.videoHash === videoHash ? report.measured : auditVideo(out, d);
  const saved = c.maybe(c.file("motion-review.json"));
  const motion =
    saved?.version === reportVersion &&
    saved.videoHash === videoHash &&
    saved.renderKey === renderKey
      ? saved
      : { ...auditMotion(out, d, a.script.blocks), videoHash, renderKey };
  c.write("motion-review.json", motion);
  const motionSummary = {
    ...motion.plan,
    report: c.io.relative(c.file("motion-review.json")),
    check: motion.rows
      .filter((row) => row.holds.length || row.check)
      .map((row) => row.id),
  };
  const points =
    report?.videoHash === videoHash &&
    fs.existsSync(path.join(previews, "review.jpg"))
      ? report.sampleFrames
      : montage(out, d, previews);
  c.write("validation.json", {
    version: 1,
    videoHash,
    measured: audit,
    motion: motionSummary,
    sampleFrames: points,
    renderKey,
    words: d.groups.flat().length,
    segments: d.groups.length,
    audioRepairs: d.audioRepairs,
    credits: a.summary.spent,
  });
  await thumbnail(c, a, d, candidate);
  fs.copyFileSync(out, target(files[0]));
  for (const [name, text] of Object.entries({
    ...docs,
    [files[2]]: srt,
    [files[3]]: transcript,
  })) {
    ensure(text.trim(), "Empty " + name);
    c.io.writeText(target(name), text);
    ensure(c.io.readText(target(name)) === text, "Incomplete " + name);
  }
  const hashes = Object.fromEntries(
    files.map((f) => [f, c.io.digest(target(f))]),
  );
  ensure(
    hashes[files[0]] === videoHash && fs.readdirSync(candidate).length === 6,
    "Incomplete candidate",
  );
  const delivery = {
    path: "Presentations/" + safeName(c.source.topic),
    source: c.source.selectionHash,
    brand: c.brand,
    hashes,
    fingerprint,
  };
  const thumbnailHash = hashes["thumbnail.png"];
  const reviewKey = hash([renderKey, thumbnailHash]);
  c.write("validation.json", {
    ...c.read("validation.json"),
    hashes,
    reviewKey,
    fingerprint,
    human: "pending",
  });
  stage(c, "validated");
  const review = c.file("content-review.md");
  const unchangedVisuals =
    prior?.hashes?.["presentation.mp4"] === videoHash &&
    prior.hashes["thumbnail.png"] === thumbnailHash &&
    valid(c, prior);
  if (
    !unchangedVisuals &&
    (!fs.existsSync(review) || !c.io.readText(review).includes(reviewKey))
  )
    return {
      status: "review_sample",
      renderKey,
      thumbnailHash,
      reviewKey,
      measured: audit,
      motion: motionSummary,
      sampleFrames: points,
      thumbnail: c.io.relative(target("thumbnail.png")),
    };
  assertCurrent(c);
  ensure(
    authored(c).fingerprint === a.fingerprint &&
      hash(c.maybe(c.p("urls.json")) || {}) === hash(urls),
    "Inputs changed before delivery",
  );
  promote(c, candidate, delivery);
  return {
    status: "delivered",
    package: delivery.path,
    digest: hash(hashes),
    human: "pending",
    credits: a.summary.spent,
    seconds: d.duration,
  };
}
