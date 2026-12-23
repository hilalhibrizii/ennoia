import { test } from "node:test";
import assert from "node:assert/strict";
import {
  chunkForTts,
  englishLinesFromBlocks,
  isEnglishSentence,
  MAX_TTS_CHARS,
  PHRASEBOOK,
  scoreSpeech,
  splitSentences,
} from "../src/speech.ts";
import { TEMPLATES } from "../src/templates.ts";

test("splitSentences keeps decimals and initials inside one sentence", () => {
  assert.deepEqual(
    splitSentences("Does Thursday at ten a.m. your time work for you? It costs 3.5 dollars. Great."),
    ["Does Thursday at ten a.m. your time work for you?", "It costs 3.5 dollars.", "Great."],
  );
  assert.deepEqual(splitSentences(""), []);
});

test("chunkForTts keeps every request within the Orpheus 200 character limit", () => {
  const sentence =
    "Based on what you shared, the next step is a twenty-minute demo with your own sample data.";
  const text = Array.from({ length: 6 }, () => sentence).join(" ");
  const chunks = chunkForTts(text);
  assert.ok(chunks.length > 1);
  for (const chunk of chunks) {
    assert.ok(chunk.length > 0);
    assert.ok(chunk.length <= MAX_TTS_CHARS, `chunk too long: ${chunk.length}`);
  }
  assert.equal(chunks.join(" ").replace(/\s+/g, " "), text);
  const longWord = "a".repeat(450);
  const wordChunks = chunkForTts(longWord);
  assert.ok(wordChunks.every((c) => c.length <= MAX_TTS_CHARS));
  assert.equal(wordChunks.join(""), longWord);
  assert.deepEqual(chunkForTts("   "), []);
});

test("isEnglishSentence accepts English and rejects Indonesian / translations", () => {
  assert.equal(isEnglishSentence("I build automated systems that pull all your sales data into one dashboard."), true);
  assert.equal(isEnglishSentence("Artinya: tim Anda mendapat angka akurat setiap pagi."), false);
  assert.equal(isEnglishSentence("Saya akan memberi kabar di setiap tahap, dan Anda bisa menghubungi saya kapan saja."), false);
  assert.equal(isEnglishSentence("Halo [Nama], ini [Namamu] dari [Perusahaan]. Apakah ada waktu dua menit?"), false);
  assert.equal(isEnglishSentence("Terima kasih sudah meluangkan waktu. Saya tahu jadwal Anda sibuk."), false);
  assert.equal(isEnglishSentence("Hmm"), false);
});

test("englishLinesFromBlocks extracts English lines from rich blocks and skips code/translations", () => {
  const lines = englishLinesFromBlocks([
    {
      type: "paragraph",
      content:
        "<strong>Hi [Name], this is [Your Name] from [Company]. Do you have two minutes?</strong>",
    },
    {
      type: "paragraph",
      content: "<em>Artinya: Halo [Nama], ini [Namamu] dari [Perusahaan]. Apakah ada waktu dua menit?</em>",
    },
    { type: "code", content: "const greeting = 'Hello there my friend, how are you today?';" },
    { type: "h2", content: "A. Membuka Percakapan (Opening)" },
    { type: "quote", content: "Subject: Cutting your morning report from 3 hours to 5 minutes" },
    {
      type: "table",
      content: JSON.stringify({
        rows: [
          ["Jangan bilang (fitur teknis)", "Katanya (nilai bisnis)"],
          [
            "I use PostgreSQL with an ETL pipeline.",
            "I build an automated system that pulls all your sales data into one live dashboard.",
          ],
        ],
      }),
    },
  ]);
  assert.deepEqual(lines, [
    "Hi [Name], this is [Your Name] from [Company].",
    "Do you have two minutes?",
    "Subject: Cutting your morning report from 3 hours to 5 minutes",
    "I use PostgreSQL with an ETL pipeline.",
    "I build an automated system that pulls all your sales data into one live dashboard.",
  ]);
});

test("scoreSpeech scores word overlap and lists missing words", () => {
  const perfect = scoreSpeech(
    "I build automated systems that pull all your sales data.",
    "i build automated systems that pull all your sales data",
  );
  assert.equal(perfect.score, 100);
  assert.equal(perfect.matched, perfect.total);
  assert.deepEqual(perfect.missing, []);

  const partial = scoreSpeech(
    "The quick brown fox jumps over the lazy dog",
    "the quick brown fox jumps over lazy dog",
  );
  assert.equal(partial.score, 89);
  assert.equal(partial.matched, 8);
  assert.equal(partial.total, 9);
  assert.deepEqual(partial.missing, ["the"]);

  const empty = scoreSpeech("Do you have two minutes?", "");
  assert.equal(empty.score, 0);
  assert.equal(empty.matched, 0);
  assert.equal(empty.missing.length, 5);

  assert.equal(scoreSpeech("", "anything").score, 0);
  const extra = scoreSpeech("Do you have two minutes?", "um so do you have two minutes okay");
  assert.ok(extra.score <= 100);
  assert.equal(extra.score, 100);
});

test("English pitching course template is registered with complete multi-page content", () => {
  const tpl = TEMPLATES.find((t) => t.id === "english-pitching");
  assert.ok(tpl, "template should exist in TEMPLATES");
  assert.ok((tpl.kind ?? "doc") === "doc");
  assert.ok(tpl.build().length > 10);

  const children = tpl.children ?? [];
  assert.equal(children.length, 10);
  const docs = children.filter((c) => c.kind === "doc");
  assert.equal(docs.length, 9);
  for (const c of docs) {
    assert.ok(c.build().length > 5, `${c.title} should have content blocks`);
  }

  const roadmap = children.find((c) => c.kind === "db");
  assert.ok(roadmap, "roadmap database child should exist");
  assert.equal(roadmap.title, "Roadmap 8 Minggu");
  assert.deepEqual(roadmap.columns, ["Fokus", "Output", "Estimasi"]);
  assert.equal(roadmap.rows?.length, 8);

  const week1 = docs.find((c) => c.title.startsWith("1 ·"));
  assert.ok(week1);
  const week1Lines = englishLinesFromBlocks(week1.build());
  assert.ok(week1Lines.length >= 30, `expected 30 golden sentences, got ${week1Lines.length}`);
  assert.ok(week1Lines.every((l) => !/^artinya\b/i.test(l)));

  const golden = PHRASEBOOK.filter((c) =>
    ["opening", "discovery", "solution", "price", "closing"].includes(c.id),
  );
  assert.equal(golden.reduce((n, c) => n + c.items.length, 0), 30);
  for (const cat of PHRASEBOOK) {
    for (const item of cat.items) {
      assert.equal(isEnglishSentence(item.en), true, `English phrase detected: ${item.en}`);
    }
  }
});
