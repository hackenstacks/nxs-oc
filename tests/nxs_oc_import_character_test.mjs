import test from "node:test";
import assert from "node:assert/strict";
import { isFantasyCharacter, fromFantasyCharacter, readCharacterFile, safeName } from "../nxs_oc_import_character.js";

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
