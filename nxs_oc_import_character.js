// Turns character files into OpenCharacters characters:
//   "fantasy-character"  Perchance character generator (perchance.org/inxs), v2-v4
//   character cards      v1, v2 and v3 (SillyTavern and others), as JSON or inside a PNG picture
// Plain functions, no browser needed: node --test tests/

const LORE_MAX = 12000; // characters: OC sends the instructions with every message, and some lore books are huge
const NAME_MAX = 64; // OC character names: A-Z a-z 0-9 _ - and spaces

export function isFantasyCharacter(json) {
  return !!json && typeof json === "object" && json.app === "fantasy-character" && typeof json.name === "string";
}

function toPlainText(html) {
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return String(html ?? "")
    .replace(/<br\s*\/?>|<\/(p|div|li)>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e) => {
      if (e[0] !== "#") return named[e.toLowerCase()] ?? all;
      const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
    })
    .replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
}

// v2 and v3 keep the fields in "data"; v1 has them at the top
export function isCharacterCard(json) {
  if (!json || typeof json !== "object" || Array.isArray(json)) return false;
  if (json.data && typeof json.data.name === "string") return /^chara_card_v[23]$/.test(json.spec);
  return !json.spec && !json.formatName && typeof json.name === "string" && ["first_mes", "personality", "mes_example"].every(k => typeof json[k] === "string");
}

// PNG card: text chunk "chara" (or "ccv3") with the card as base64 JSON. -> card object or null
export function readPngCard(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 33 || view.getUint32(0) !== 0x89504e47) return null;
  const latin = new TextDecoder("latin1"), found = {};
  for (let i = 8; i + 12 <= bytes.length;) {
    const size = view.getUint32(i), type = latin.decode(bytes.subarray(i + 4, i + 8)), start = i + 8;
    if (start + size > bytes.length) break;
    if (type === "tEXt") {
      const zero = bytes.indexOf(0, start), key = latin.decode(bytes.subarray(start, zero));
      if (zero > 0 && zero < start + size && (key === "chara" || key === "ccv3")) {
        try {
          const raw = atob(latin.decode(bytes.subarray(zero + 1, start + size)).trim());
          const card = JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, c => c.charCodeAt(0))));
          if (isCharacterCard(card) || card?.data?.name) found[key] = card;
        } catch (e) { /* not a readable card: keep looking */ }
      }
    }
    i = start + size + 4;
  }
  const card = found.chara || found.ccv3 || null;
  if (card && card.data && !isCharacterCard(card)) card.spec = "chara_card_v2"; // some tools leave the version out
  return card;
}

// -> {character, chat} for a file we know, null for any other file
export function readCharacterFile(json, userName = "") {
  if (isFantasyCharacter(json)) return fromFantasyCharacter(json);
  if (isCharacterCard(json)) return fromCharacterCard(json, userName);
  return null;
}

// first usable picture: data: image, https link, or bare base64 as some cards store it
function pictureUrl(...candidates) {
  const bare = { "/9j/": "jpeg", "iVBOR": "png", "UklGR": "webp", "R0lGO": "gif" };
  for (const u of candidates) {
    if (typeof u !== "string") continue;
    if (/^(data:image\/[a-z+.-]+;base64,[A-Za-z0-9+/=]+|https:\/\/[^\s"'()<>\\]+)$/i.test(u)) return u;
    const kind = Object.keys(bare).find(k => u.startsWith(k));
    if (kind && u.length > 100 && /^[A-Za-z0-9+/=]+$/.test(u)) return `data:image/${bare[kind]};base64,${u}`;
  }
  return "";
}

function fillNames(text, charName, userName) {
  return text.replace(/\{\{?user\}?\}|<USER>/gi, () => userName).replace(/\{\{?char\}?\}|<BOT>/gi, () => charName);
}

export function safeName(name) {
  const plain = String(name ?? "").normalize("NFD").replace(/[^A-Za-z0-9_\- ]/g, "").replace(/ +/g, " ").trim();
  return plain.slice(0, NAME_MAX).trim() || "Unnamed";
}

// -> [{author: "user"|"ai", content}] from lines like "User: hello" / "Barnaby: *looks up*"
function chatMessages(json) {
  return (Array.isArray(json.chat) ? json.chat : [])
    .filter(line => typeof line === "string")
    .map(line => {
      if (/^User:/.test(line)) return { author: "user", content: line.slice(5).trim() };
      const own = json.name + ":";
      return { author: "ai", content: (line.startsWith(own) ? line.slice(own.length) : line).trim() };
    })
    .filter(m => m.content);
}

// -> {character: defaults for OC's character editor, chat: messages for a thread of their own}
export function fromFantasyCharacter(json) {
  const fullName = toPlainText(json.name) || "Unnamed";
  const parts = [`You are ${fullName}. Stay in character and reply as ${fullName}.`];

  // sheetPlain runs its lines together ("...TuskAge: 42"), so the HTML sheet comes first
  const sheet = toPlainText(json.sheetHtml) || toPlainText(json.sheetPlain);
  if (sheet) parts.push(sheet);
  const looks = toPlainText(json.visualPrompt);
  if (looks) parts.push(`Looks, for pictures: ${looks}`);

  const lore = (Array.isArray(json.lore) ? json.lore : [])
    .filter(l => l && l.enabled !== false)
    .map(l => {
      const text = toPlainText(l.text), title = toPlainText(l.title);
      return text && `- ${title && title !== l.type ? title + ": " : ""}${text}`;
    })
    .filter(Boolean);
  if (lore.length) parts.push("Memories and lore:\n" + lore.join("\n"));
  const summary = toPlainText(json.chatSummary);
  if (summary) parts.push(`The story so far: ${summary}`);

  return {
    character: {
      name: safeName(fullName),
      systemMessage: fillNames(parts.join("\n\n"), fullName, "the user"),
      avatarUrl: pictureUrl(json.avatar, json.full),
      initialMessages: [],
    },
    chat: chatMessages(json),
  };
}

export function fromCharacterCard(json, userName = "") {
  const d = json.data && typeof json.data.name === "string" ? json.data : json;
  const text = v => (typeof v === "string" ? v.replace(/\r\n/g, "\n").trim() : "");
  const fullName = text(d.name) || "Unnamed";
  const parts = [text(d.system_prompt).replace(/\{\{original\}\}/gi, "").trim() || `You are ${fullName}. Stay in character and reply as ${fullName}.`];
  if (text(d.description)) parts.push(text(d.description));
  if (text(d.personality)) parts.push(`Personality: ${text(d.personality)}`);
  if (text(d.scenario)) parts.push(`Scenario: ${text(d.scenario)}`);
  const entries = Array.isArray(d.character_book?.entries) ? d.character_book.entries : [];
  const wanted = entries.filter(e => e && e.enabled !== false && text(e.content));
  const lore = [];
  let size = 0;
  for (const e of [...wanted.filter(e => e.constant), ...wanted.filter(e => !e.constant)]) { // always-on entries first
    const line = `- ${text(e.content)}`;
    if (size + line.length > LORE_MAX) continue;
    size += line.length;
    lore.push(line);
  }
  if (lore.length) parts.push("Memories and lore:\n" + lore.join("\n"));
  const leftOut = wanted.length - lore.length;
  if (text(d.mes_example)) parts.push(`Example messages, for the writing style:\n${text(d.mes_example)}`);

  const first = text(d.first_mes);
  return {
    character: {
      name: safeName(fullName),
      systemMessage: fillNames(parts.join("\n\n"), fullName, "the user"),
      reminderMessage: fillNames(text(d.post_history_instructions).replace(/\{\{original\}\}/gi, "").trim(), fullName, "the user"),
      avatarUrl: pictureUrl(d.avatar, d._aiNexusData?.avatarUrl),
      initialMessages: first ? [{ author: "ai", content: fillNames(first, fullName, userName || "you"), hiddenFrom: [] }] : [],
    },
    chat: [],
    leftOut,
  };
}

// ── looks for pictures ──────────────────────────────────────────────────────
// imported characters have a line made for pictures; otherwise the start of the sheet has to do
export function looksOf(character) {
  const sheet = String(character?.systemMessage || "");
  return (sheet.match(/^Looks, for pictures: (.+)$/m)?.[1] || sheet.match(/^Appearance: (.+)$/m)?.[1] || sheet).slice(0, 400).trim();
}

// "/image you by a window" is about the character, "/image a red apple" is not
export function picturePrompt(prompt, character) {
  const split = t => t.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const name = String(character?.name || ""), words = split(prompt);
  // name parts count with their capitals only: "Red" is the character, "a red apple" is not
  const parts = split(name).filter(w => !/^(the|a|an|of|and)$/i.test(w));
  const about = words.some(w => /^(you|your|yourself)$/i.test(w) || parts.includes(w)) || (!!name && ` ${words.join(" ")} `.toLowerCase().includes(` ${split(name).join(" ")} `.toLowerCase()));
  const looks = about ? looksOf(character) : "";
  return looks ? `${looks}. Scene: ${prompt.replace(/\byour\b/gi, "their").replace(/\b(you|yourself)\b/gi, "the character")}` : prompt;
}
