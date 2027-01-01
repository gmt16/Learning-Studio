import { alignedWords } from "./timeline.mjs";
import fs from "node:fs";
import { ensure, sha256 } from "../../next-lesson/scripts/io.mjs";
import { hash, pcm } from "./media.mjs";
export function client(voice) {
  const token = process.env.ELEVENLABS_API_KEY;
  ensure(token, "ELEVENLABS_API_KEY is unavailable");
  delete process.env.ELEVENLABS_API_KEY;
  async function api(route, body) {
    const r = await fetch("https://api.elevenlabs.io/v1/" + route, {
      redirect: "error",
      headers: { "xi-api-key": token, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(110000),
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    });
    if (!r.ok) {
      const status = (await r.json().catch(() => ({})))?.detail?.status;
      throw Error(
        "ElevenLabs HTTP " +
          r.status +
          " " +
          (/^[\w-]+$/.test(status || "") ? status : ""),
      );
    }
    return r;
  }
  return {
    async check() {
      const v = await (await api("voices/" + voice.id)).json();
      ensure(v.voice_id === voice.id, "Configured voice unavailable");
      const s = await (await api("user/subscription")).json();
      const remaining = s.character_limit - s.character_count;
      ensure(Number.isFinite(remaining), "Unavailable quota");
      return { voice: v.name, remaining };
    },
    async issue(req) {
      const r = await api(
        "text-to-speech/" +
          req.id +
          "/with-timestamps?output_format=" +
          req.format,
        req.body,
      );
      const cost = r.headers.get("character-cost");
      const { audio_base64, alignment, normalized_alignment } = await r.json();
      return {
        audio_base64,
        alignment,
        normalized_alignment,
        cost: cost === null ? null : Number(cost),
        request: r.headers.get("request-id"),
      };
    },
  };
}
const tokens = (text) => [...text.matchAll(/\S+/gu)].map((m) => m[0]);
export function mapping(b) {
  const spans = tokens(b.display).map((word) => {
    let spoken = word;
    for (const [key, value] of Object.entries(b.pronunciation))
      spoken = spoken.replace(
        new RegExp(
          "(?<![\\p{L}\\d])" + RegExp.escape(key) + "(?![\\p{L}\\d])",
          "gu",
        ),
        value,
      );
    return { word, spoken };
  });
  ensure(
    spans.map((x) => x.spoken).join(" ") === b.spoken,
    "Resolve pronunciation in " + b.id,
  );
  return spans;
}
export function align(b, a, duration, audioHash) {
  const {
    characters: letters,
    character_start_times_seconds: starts,
    character_end_times_seconds: ends,
  } = a;
  ensure(
    letters.join("") === b.spoken &&
      starts.length === letters.length &&
      ends.length === letters.length,
    "Alignment text mismatch " + b.id,
  );
  const corrections = [];
  for (let i = 0; i < letters.length; i++) {
    ensure(
      Number.isFinite(starts[i]) &&
        Number.isFinite(ends[i]) &&
        starts[i] >= 0 &&
        ends[i] >= starts[i] &&
        (!i || starts[i] + 0.002 >= ends[i - 1]),
      "Invalid character timing " + b.id + " " + i,
    );
  }
  let needsReview = false;
  let cursor = 0;
  let words = mapping(b).map(({ word, spoken }, spansIndex) => {
    const start = starts[cursor];
    cursor += [...spoken].length;
    let end = ends[cursor - 1];
    cursor++;
    if (end > duration) {
      ensure(end - duration <= 0.125, "Audio truncated: " + b.id);
      corrections.push({ word, raw: end, end: duration });
      end = duration;
    }
    // A provider may assign an audible word zero duration between two
    // spaces. Only accept a reviewed interval inside the neighboring gap.
    // alignedWords also verifies the hash, every token and the full timeline.
    const first = cursor - 1 - [...spoken].length;
    const reviewed = b.wordTiming?.words[spansIndex];
    const collapsed = start === end && start < duration &&
      first >= 2 && cursor < letters.length &&
      letters[first - 1] === " " && letters[cursor - 1] === " " &&
      reviewed && reviewed[1] >= ends[first - 2] && reviewed[2] <= starts[cursor];
    const clipped = start >= end && start >= duration && cursor === letters.length + 1;
    if ((clipped || collapsed) && b.wordTiming && audioHash) {
      needsReview = true;
      return { word, start, end };
    }
    ensure(start < end, "Empty word: " + word);
    return { word, start, end };
  });
  if (needsReview)
    words = alignedWords(b, { hash: audioHash, duration, words });
  ensure(duration - words.at(-1).end < 2, "Unexplained tail " + b.id);
  return { duration, words, corrections };
}
// Keep raw file hashes unchanged. Only request identity ignores map insertion order.
function requestHash(value) {
  return sha256(
    JSON.stringify(value, (_, v) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, v[k]]),
          )
        : v,
    ),
  );
}
export function requests(voice, blocks) {
  const unique = new Map();
  for (const b of blocks) {
    mapping(b);
    const req = {
      id: voice.id,
      format: voice.format,
      body: {
        text: b.spoken,
        model_id: voice.model,
        language_code: voice.language,
        voice_settings: voice.settings,
        ...b.context,
      },
      pronunciation: b.pronunciation,
    };
    const key = requestHash(req);
    const entry = unique.get(key) || {
      key,
      req,
      blocks: [],
      characters: [...b.spoken].length,
      estimate: Math.ceil([...b.spoken].length * voice.creditsPerCharacter),
    };
    entry.blocks.push(b);
    unique.set(key, entry);
  }
  return [...unique.values()];
}
function resolvedAttempt(entry) {
  const r = entry.resolution;
  return (
    entry.status === "reconciled" &&
    typeof r?.evidence === "string" &&
    r.evidence.trim().length > 0 &&
    ((r.outcome === "not_processed" && entry.cost === 0) ||
      (r.outcome === "charged_no_audio" &&
        Number.isFinite(entry.cost) &&
        entry.cost > 0))
  );
}

export function reconcile(c, { key, at, outcome, cost, evidence }) {
  const ledger = c.read("audio/ledger.json");
  const entry = ledger.entries[key];
  ensure(
    /^[a-f0-9]{64}$/.test(key) &&
      entry &&
      entry.at === at &&
      ["uncertain", "sent", "saved", "reconciled"].includes(entry.status) &&
      !resolvedAttempt(entry),
    "Check outstanding attempt and timestamp",
  );
  ensure(
    !fs.existsSync(c.file("audio/" + key + "/response.json")),
    "Recover existing response first",
  );
  ensure(entry.cost == null || entry.cost === cost, "Recorded cost mismatch");
  const updated = {
    ...entry,
    status: "reconciled",
    cost,
    resolution: {
      outcome,
      evidence,
      previousStatus: entry.status,
      at: new Date().toISOString(),
    },
  };
  ensure(
    resolvedAttempt(updated),
    "Supply provider evidence, outcome and actual cost",
  );
  ledger.entries[key] = updated;
  c.write("audio/ledger.json", ledger);
  c.log("Reconciled " + key + " / " + outcome + " / credits " + cost);
  return { status: "reconciled", key, outcome, cost };
}

export function inventory(c, voice, blocks, decode = pcm) {
  return inspectRequests(c, voice, blocks, decode);
}

// Status checks receipts but never repairs the ledger, writes audio or decodes it.
export function creditStatus(c, voice, blocks) {
  const { estimate, spent, calls, reused } = inspectRequests(
    c, voice, blocks, null,
  ).summary;
  return { estimate, spent, calls, reused };
}

function inspectRequests(c, voice, blocks, decode) {
  const readOnly = decode === null;
  const savedLedger = c.maybe(c.file("audio/ledger.json"));
  ensure(
    savedLedger ||
      !(
        c.record?.voiceStarted ||
        c.record?.cost ||
        (fs.existsSync(c.file("audio")) &&
          fs.readdirSync(c.file("audio")).length)
      ),
    "Restore missing ledger before any paid call",
  );
  const ledger = savedLedger || { version: 1, entries: {} };
  const persist = () => c.write("audio/ledger.json", ledger);
  const rows = requests(voice, blocks),
    missing = [],
    resolved = Object.create(null);
  // Legacy responses are addressed by their original, order-sensitive hashes.
  // Resolve aliases without moving files, rewriting receipts or losing past charges.
  const cached = new Map();
  const retries = new Map();
  for (const [key, entry] of Object.entries(ledger.entries)) {
    ensure(/^[a-f0-9]{64}$/.test(key), "Invalid ledger key");
    const file = "audio/" + key + "/response.json";
    if (fs.existsSync(c.file(file))) {
      if (entry.canonical) {
        cached.set(key, key);
      } else {
        const r = c.read(file);
        ensure(
          r.key === key &&
            hash(r.parameters) === key &&
            (!entry.digest || entry.digest === hash(r)),
          "Corrupt legacy response " + entry.block,
        );
        cached.set(requestHash(r.parameters), key);
      }
      continue;
    }
    if (!readOnly && entry.status === "sent") {
      entry.status = "uncertain";
      persist();
    }
    ensure(
      resolvedAttempt(entry),
      "Reconcile " +
        entry.status +
        " request for " +
        entry.block +
        " before any retry (" +
        key +
        " at " +
        entry.at +
        ")",
    );
    const row = rows.find(
      (r) =>
        r.key === key ||
        (!entry.canonical &&
          (hash(r.req) === key || r.blocks.some((b) => b.id === entry.block))),
    );
    if (row) retries.set(row.key, key);
  }
  if (savedLedger)
    for (const name of fs.readdirSync(c.file("audio")))
      ensure(
        !/^[a-f0-9]{64}$/.test(name) ||
          ledger.entries[name] ||
          (ledger.history?.some((entry) => entry.key === name) &&
            !fs.existsSync(c.file("audio/" + name + "/response.json"))),
        "Recover missing ledger entry before spending",
      );
  function recover(row) {
    const { key, blocks } = row,
      entry = ledger.entries[key],
      dir = "audio/" + key + "/";
    if (!entry) {
      ensure(
        !fs.existsSync(c.file(dir + "response.json")),
        "Recover missing ledger before spending",
      );
      return false;
    }
    if (resolvedAttempt(entry) && !fs.existsSync(c.file(dir + "response.json")))
      return false;
    const r = c.read(dir + "response.json");
    ensure(
      r.key === key &&
        requestHash(r.parameters) === requestHash(row.req) &&
        (!entry.digest || entry.digest === hash(r)),
      "Corrupt response " + entry.block,
    );
    if (readOnly) {
      ensure(
        entry.status === "saved" && entry.digest && entry.cost === r.cost,
        "Recover receipt for " + entry.block,
      );
      return true;
    }
    const data = Buffer.from(r.audio_base64, "base64");
    const audio = c.file(dir + "original.mp3");
    if (!fs.existsSync(audio) || c.io.digest(audio) !== sha256(data)) {
      fs.writeFileSync(audio + ".tmp", data);
      fs.renameSync(audio + ".tmp", audio);
    }
    const track = decode(audio);
    ensure(track.length > 0 && track.length % 2 === 0, "Invalid audio");
    for (const b of blocks) {
      const timing = align(b, r.alignment, track.length / 96000, sha256(data));
      const meta = { key, hash: sha256(data), ...timing };
      const name = "audio/" + b.id + ".json";
      if (hash(c.maybe(c.file(name)) || null) !== hash(meta))
        c.write(name, meta);
      resolved[b.id] = { ...meta, track };
    }
    if (
      entry.status !== "saved" ||
      !entry.digest ||
      entry.cost !== r.cost ||
      entry.request !== r.request
    ) {
      Object.assign(entry, {
        digest: hash(r),
        status: "saved",
        cost: r.cost,
        request: r.request,
      });
      persist();
    }
    ensure(
      Number.isFinite(r.cost) && r.cost >= 0 && r.cost <= row.estimate,
      "Check actual cost for " + entry.block,
    );
    return true;
  }
  for (const row of rows) {
    const prior = cached.get(row.key);
    if (prior) row.key = prior;
    else row.retry = retries.get(row.key);
    if (!recover(row)) missing.push(row);
  }
  for (const entry of Object.values(ledger.entries))
    ensure(
      (entry.status === "saved" &&
        Number.isFinite(entry.cost) &&
        entry.cost <= entry.reserved) ||
        resolvedAttempt(entry),
      "Unresolved previous request: " + entry.block,
    );
  const sum = (k) => missing.reduce((s, r) => s + r[k], 0);
  const pending = missing.map(
    ({ key, blocks, characters, estimate, retry }) => ({
      key,
      blocks: blocks.map((b) => b.id),
      characters,
      estimate,
      ...(retry && { retry, previous: ledger.entries[retry] }),
    }),
  );
  const summary = {
    calls: missing.length,
    pending,
    changes: missing.flatMap((row) =>
      row.blocks.flatMap((b) => {
        const previous = c.maybe(c.file("audio/" + b.id + ".json"))?.key;
        if (!previous || previous === row.key) return [];
        const before = c.maybe(
          c.file("audio/" + previous + "/response.json"),
        )?.parameters;
        const fields = before
          ? [
              "id",
              "format",
              "pronunciation",
              "text",
              "model_id",
              "language_code",
              "voice_settings",
              "previous_text",
              "next_text",
            ].filter(
              (f) =>
                requestHash([before[f] ?? before.body?.[f]]) !==
                requestHash([row.req[f] ?? row.req.body?.[f]]),
            )
          : ["unavailable prior request"];
        return [{ block: b.id, fields, characters: row.characters }];
      }),
    ),
    characters: sum("characters"),
    estimate: sum("estimate"),
    reused: rows.length - missing.length,
    spent: [...Object.values(ledger.entries), ...(ledger.history || [])].reduce(
      (s, x) => s + (x.cost || 0),
      0,
    ),
    plan: hash(pending),
  };
  if (readOnly) return { summary };
  function save(row, r) {
    const key = row.key;
    c.write("audio/" + key + "/response.json", {
      ...r,
      key,
      parameters: row.req,
    });
    recover(row);
  }
  function reserve(row, status) {
    if (row.retry) {
      const old = ledger.entries[row.retry];
      ensure(
        status === "sent" && old && resolvedAttempt(old),
        "Duplicate issuance",
      );
      (ledger.history ??= []).push({ key: row.retry, ...old });
      delete ledger.entries[row.retry];
    }
    ensure(!ledger.entries[row.key], "Duplicate issuance");
    ledger.entries[row.key] = {
      canonical: true,
      block: row.blocks[0].id,
      status,
      at: new Date().toISOString(),
      characters: row.characters,
      reserved: row.estimate,
    };
    persist();
  }
  return {
    summary,
    resolved,
    ledger,
    missing,
    import(row, response) {
      reserve(row, "imported");
      save(row, { ...response, cost: 0, request: "local" });
    },
    async produce(provider, expected, retry = false) {
      ensure(
        summary.plan === expected,
        "Estimate changed. Inspect remaining blocks.",
      );
      if (!missing.length) return;
      ensure(
        !missing.some((row) => row.retry) || retry === true,
        "Review reconciled costs and authorize a new attempt with --retry",
      );
      const account = await provider.check();
      ensure(account.remaining >= summary.estimate, "Insufficient quota");
      let left = summary.characters;
      for (const row of missing) {
        left -= row.characters;
        ensure(left >= 0, "Character limit");
        if (c.record && !c.record.voiceStarted) {
          c.record.voiceStarted = true;
          c.write("state.json", c.record);
        }
        reserve(row, "sent");
        let response;
        try {
          response = await provider.issue(row.req);
        } catch (e) {
          ledger.entries[row.key].status = "uncertain";
          persist();
          throw Error("Uncertain " + row.blocks[0].id + " / " + e.message);
        }
        save(row, response);
        c.log("Saved " + row.blocks[0].id + " / credits " + response.cost);
      }
    },
  };
}
