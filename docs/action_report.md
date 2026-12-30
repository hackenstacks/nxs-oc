# nxs-oc - Action Report

**Project:** /home/user/NeXuS/projects/nxs-oc
**Created:** 2026-12-30

---


## Import button accepts character files (2026-12-30 00:29)

- **Status:** ✅ TESTED
- **What:** OC's import button now takes fantasy-character files (Perchance generator, v2-v4) and chara_card_v2 JSON.
- **Why:** It only knew OC exports and TavernAI chats; other JSON failed.
- **How:** nxs_oc_import_character.js converts the file, then OC's own character editor opens filled in. Sheet, looks, lore and summary go into the instructions; the avatar is kept; a saved chat becomes its own thread. Character files never reach the delete-existing-data option. Not imported: extra pictures, creator notes. Lore is always sent, not by keyword.
- **Files:** index.html, nxs_oc_import_character.js, tests/nxs_oc_import_character_test.mjs. Also installed in characters/OpenCharacters-0.0.5, the folder Bifrost serves (NEXUS_APP_OC_static); backup org-2026-12-30-index.html in both.
- **Testing:** 9 unit tests; 17 real files converted; 4 imported in a real browser through Bifrost; OC's own export still imports. Not tested: Firefox, PNG cards, v3 cards.
- **Tickets:** 765b846b40, de312adef6

---


## Import PNG character cards (2026-12-30 00:47)

- **Status:** ✅ TESTED
- **What:** The import button also takes PNG character cards, v1, v2 and v3 (and v3 JSON).
- **Why:** Characters from the Character Forge and the PNG² editor should go straight into OC.
- **How:** readPngCard() reads the chara/ccv3 text chunk; the picture becomes the avatar (at most 512 pixels). Lore is capped at 12,000 characters, always-on entries first, with a message about what was left out: one card had 350,000.
- **Files:** index.html, nxs_oc_import_character.js, tests/. Installed in characters/OpenCharacters-0.0.5 too.
- **Testing:** 12 unit tests; all 172 cards in NeXuS/characters readable; a Forge card, a v1 card and a v3 card imported in a real browser. Not tested: Firefox.
- **Ticket:** c9c55961b2

---


## OC talks through Hermod: chat, pictures, video (2026-12-30 01:00)

- **Status:** ✅ TESTED on a separate test server; needs the Bifrost restart to work live
- **What:** Hermod is in OC's provider bar. /video and /animate go to Hermod and video answers get a player. /image and the picture button now send the character's looks.
- **Why:** Anon wants pictures and video in OC through Bifrost.
- **How:** looksOf() and picturePrompt() in nxs_oc_import_character.js; nxsShowVideos() in index.html. The bar itself never worked: a script Bifrost adds to the page overrode it (bifrost-bridge ticket 443bd5c364).
- **Files:** index.html, nxs_oc_import_character.js, tests/. Installed in characters/OpenCharacters-0.0.5.
- **Testing:** 13 unit tests; in a real browser with the fixed script: chat and a 5 s video through Hermod (checked in Bifrost's log), a picture that matches the sheet. Groq was reached but refused with 403. Not tested: /animate and /edit in OC, voice (not built yet).
- **Ticket:** 9e11855e84

---

