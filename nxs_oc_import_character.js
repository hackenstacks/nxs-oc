// Turns character files into OpenCharacters characters:
//   "fantasy-character"  Perchance character generator (perchance.org/inxs), v2-v4
//   "chara_card_v2"      character card JSON (SillyTavern and others)
// Plain functions, no browser needed: node --test tests/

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

export function isCharacterCard(json) {
  return !!json && typeof json === "object" && json.spec === "chara_card_v2" && !!json.data && typeof json.data.name === "string";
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
  const d = json.data;
  const text = v => (typeof v === "string" ? v.replace(/\r\n/g, "\n").trim() : "");
  const fullName = text(d.name) || "Unnamed";
  const parts = [text(d.system_prompt).replace(/\{\{original\}\}/gi, "").trim() || `You are ${fullName}. Stay in character and reply as ${fullName}.`];
  if (text(d.description)) parts.push(text(d.description));
  if (text(d.personality)) parts.push(`Personality: ${text(d.personality)}`);
  if (text(d.scenario)) parts.push(`Scenario: ${text(d.scenario)}`);
  const entries = Array.isArray(d.character_book?.entries) ? d.character_book.entries : [];
  const lore = entries.filter(e => e && e.enabled !== false && text(e.content)).map(e => `- ${text(e.content)}`);
  if (lore.length) parts.push("Memories and lore:\n" + lore.join("\n"));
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
  };
}
