import test from "node:test";
import assert from "node:assert/strict";
import { isFantasyCharacter, fromFantasyCharacter, readCharacterFile, readPngCard, looksOf, picturePrompt, safeName } from "../nxs_oc_import_character.js";

const FILE = {
  v: 4, app: "fantasy-character", name: 'Zoë "The Brush" Tusk', race: "Bugbear",
  sheetHtml: '<div class="charSection"><b>Name:</b> Zoë</div><div class="charSection"><b>Class:</b> Painter &amp; Scribe</div>',
  sheetPlain: "Name: ZoëClass: Painter", visualPrompt: "rust-colored fur, linen apron", avatar: "data:image/jpeg;base64,/9j/4AAQ", full: "",
  extras: [{ prompt: "x", url: "data:image/jpeg;base64,AAAA" }],
  chat: ["User: Hello: friend", 'Zoë "The Brush" Tusk: *looks up*\nYes?', 'Zoë "The Brush" Tusk: ', "A knock at the door"],
  chatSummary: "They met.", lore: [
    { title: "memory", type: "memory", text: "{user} is a friend", enabled: true },
    { title: "Secret", type: "memory", text: "Is a painter", enabled: true }, { title: "Off", text: "hidden", enabled: false }],
};

test("knows the format, and leaves other files alone", () => {
  assert.ok(isFantasyCharacter(FILE));
  for (const other of [null, [], "x", { formatName: "dexie" }, { spec: "chara_card_v2", data: {} }]) assert.ok(!isFantasyCharacter(other));
});
test("names fit what OC allows", () => {
  assert.equal(safeName(FILE.name), "Zoe The Brush Tusk");
  assert.equal(safeName('""'), "Unnamed");
  assert.match(safeName("Ab ".repeat(60)), /^[A-Za-z0-9_\- ]{1,64}$/);
});
test("sheet, looks, lore and avatar arrive", () => {
  const { character: c } = fromFantasyCharacter(FILE);
  for (const s of ['You are Zoë "The Brush" Tusk.', "Name: Zoë\nClass: Painter & Scribe", "Looks, for pictures: rust-colored fur", "- the user is a friend", "- Secret: Is a painter", "The story so far: They met."])
    assert.ok(c.systemMessage.includes(s), s);
  assert.ok(!/hidden|<div|&amp;/.test(c.systemMessage));
  assert.equal(c.avatarUrl, FILE.avatar);
  assert.deepEqual(c.initialMessages, []);
});
test("chat keeps who said what, without empty lines", () => {
  assert.deepEqual(fromFantasyCharacter(FILE).chat, [
    { author: "user", content: "Hello: friend" }, { author: "ai", content: "*looks up*\nYes?" }, { author: "ai", content: "A knock at the door" }]);
});
test("odd picture links are dropped, missing parts are fine", () => {
  assert.equal(fromFantasyCharacter({ ...FILE, avatar: "javascript:alert(1)", full: 'https://x/y") ;' }).character.avatarUrl, "");
  const { character, chat } = fromFantasyCharacter({ app: "fantasy-character", name: "Bo" });
  assert.equal(character.name, "Bo"); assert.deepEqual(chat, []);
});

const card = data => ({ spec: "chara_card_v2", spec_version: "2.0", data: { name: "Bo", ...data } });

test("v2 card: every text field arrives where OC wants it", () => {
  const { character: c, chat } = readCharacterFile(card({
    description: "{{char}} is an elf.", personality: "Kind to {{user}}", scenario: "A tavern", first_mes: "Hello {{user}}, I am {{char}}.",
    mes_example: "<START>\n{{char}}: Hm.", post_history_instructions: "Be brief.", creator_notes: "for people only",
    character_book: { entries: [{ keys: [], content: "Has a cat", enabled: true }, { content: "off", enabled: false }] } }), "Sam");
  for (const s of ["You are Bo.", "Bo is an elf.", "Personality: Kind to the user", "Scenario: A tavern", "- Has a cat", "Bo: Hm."]) assert.ok(c.systemMessage.includes(s), s);
  assert.ok(!/for people only|- off/.test(c.systemMessage));
  assert.deepEqual(c.initialMessages, [{ author: "ai", content: "Hello Sam, I am Bo.", hiddenFrom: [] }]);
  assert.equal(c.reminderMessage, "Be brief."); assert.deepEqual(chat, []);
});
test("v2 card: own system prompt wins, $ signs survive", () => {
  const c = readCharacterFile(card({ name: "Bo $& Co", system_prompt: "Act as {{char}}. {{original}}", first_mes: "$1 for {{user}}" })).character;
  assert.equal(c.systemMessage, "Act as Bo $& Co."); assert.equal(c.initialMessages[0].content, "$1 for you");
});
test("v2 card: avatars as base64, link or none", () => {
  const a = avatar => readCharacterFile(card({ avatar })).character.avatarUrl, raw = "/9j/" + "A".repeat(200);
  assert.equal(a(raw), "data:image/jpeg;base64," + raw);
  assert.equal(a("https://x.y/z.png"), "https://x.y/z.png");
  assert.equal(a("none"), ""); assert.equal(a("javascript:alert(1)"), "");
});
test("other files are left to OC's own import", () => {
  for (const j of [null, [], { formatName: "dexie" }, { spec: "chara_card_v2" }, { spec: "x", data: { name: "a" } }]) assert.equal(readCharacterFile(j), null);
});

function png(...texts) {
  const part = (type, body) => { const b = Buffer.alloc(12 + body.length); b.writeUInt32BE(body.length, 0); b.write(type, 4, "latin1"); body.copy(b, 8); return b; };
  return new Uint8Array(Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), part("IHDR", Buffer.alloc(13)),
    ...texts.map(([k, v]) => part("tEXt", Buffer.from(k + "\0" + (typeof v === "string" ? v : Buffer.from(JSON.stringify(v)).toString("base64")), "latin1"))), part("IEND", Buffer.alloc(0))]));
}
test("PNG cards: v1, v2, v3, letters outside ASCII", () => {
  const v1 = { name: "Zoë", description: "d", personality: "p", scenario: "", first_mes: "Hi", mes_example: "" };
  assert.equal(readCharacterFile(readPngCard(png(["chara", v1]))).character.name, "Zoe");
  assert.ok(readCharacterFile(readPngCard(png(["chara", card({ name: "Zoë" })]))).character.systemMessage.includes("Zoë"));
  assert.equal(readCharacterFile(readPngCard(png(["ccv3", { ...card({}), spec: "chara_card_v3" }]))).character.name, "Bo");
  assert.equal(readCharacterFile(readPngCard(png(["chara", { data: { name: "NoSpec" } }]))).character.name, "NoSpec");
});
test("PNG cards: plain, broken or cut-off pictures are refused quietly", () => {
  for (const p of [png(), png(["chara", "%%%"]), png(["Comment", card({})]), png(["chara", card({})]).slice(0, 60), new Uint8Array(4)]) assert.equal(readPngCard(p), null);
});

test("huge lore books are cut, always-on entries stay", () => {
  const entries = [...Array(100)].map((_, i) => ({ content: `${i} ` + "x".repeat(500), enabled: true })).concat({ content: "IMPORTANT", constant: true });
  const { character: c, leftOut } = readCharacterFile(card({ character_book: { entries } }));
  assert.ok(c.systemMessage.length < 12500 && c.systemMessage.includes("IMPORTANT")); assert.ok(leftOut > 70);
  assert.equal(readCharacterFile(card({})).leftOut, 0);
});

test("pictures of the character get its looks, other pictures don't", () => {
  const c = { name: "The Red Bo", systemMessage: "You are Bo.\nAppearance: tall\nLooks, for pictures: green coat" };
  assert.equal(looksOf(c), "green coat"); assert.equal(looksOf({ systemMessage: "Appearance: tall" }), "tall"); assert.equal(looksOf(undefined), "");
  assert.equal(picturePrompt("you by your window", c), "green coat. Scene: the character by their window");
  assert.equal(picturePrompt("Bo's house", c), "green coat. Scene: Bo's house");
  assert.equal(picturePrompt("the red bo dancing", c), "green coat. Scene: the red bo dancing"); assert.equal(picturePrompt("a red apple", c), "a red apple");
  assert.equal(picturePrompt("a bottle by the window", c), "a bottle by the window"); assert.equal(picturePrompt("you", undefined), "you");
});
