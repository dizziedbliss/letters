# Changelog

All notable changes to this website are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- The Scrapbook door is open: one endless board for the two of you at `/board`, laid out like FigJam. Marker, highlighter, washi tape and eraser; sticky notes, shapes, arrows, text, sections, tables and stamps; photos (pick, paste or drop them), GIFs and stickers. Move, resize, turn, recolour, copy and layer anything, and undo your own steps. Move around with two fingers, the mouse wheel or the hand. Everything saves by itself, and what you do without signal is kept on your device and saved when it's back. Needs migration `0019`.
- The Scrapbook is live: you see each other's cursor, strokes as they're drawn, words as they're typed and things as they're dragged. "Saumi is here" shows at the top, and tapping it takes you to what they're looking at. The Scrapbook tile on Home shows when the other person is on the board. If you draw while they're not there, their phone gets a notification, at most one an hour. Needs migration `0019`.
- Paw-do, cat ludo for the two of you at `/games/pawdo`: a sunny 3D garden with cat castles, a big die, cat stickers and sound, each on your own phone. Classic or Quick rules, and optional chaos tiles. Needs migration `0018`; without it the game plays on one phone.
- Gold & Glory has sound: a lo-fi loop, dice clacks and a coin chime, each with a switch in the table menu.
- Games door: Gold & Glory, a 3D fantasy board game for the two of you at `/games/realm`, each on your own phone (cel-shaded board, dice that tumble, pawn cats that hop square by square, a dungeon master who narrates and an opening story). Full rules: rent, doubles, the Dungeon, auctions, trades, mortgages, debts and bankruptcy, towers and keeps, two 16-card decks, and ending the tale early by counting the gold. The game is saved after every move, so closing or refreshing picks up where you were, and your partner's moves replay live. Chat and cat stickers cross the table. Needs migration `0016`.
- The Games page is now one themed card per game; the jigsaw moved to its own page at `/games/jigsaw`. Migration `0017` points its notification there (without it the notification opens the Games page).
- Gold & Glory house rules: before a tale begins, pick starting gold, the wages for passing the inn and the Dungeon bribe, or one of three presets.
- Gold & Glory: no more freeze on the first dice throw.
- Jigsaws of about 100, 200, 500 and 1000 pieces, and a warning when the photo is too small.
- Jigsaw: loose pieces are tipped in one heap, pieces have a bevelled shine, pieces click into any slot their shape fits (right place or not) and can be pulled out again, an OUTLINES toggle shows the cuts, and the game uses the whole screen.
- Jigsaw zoom: mouse wheel, pinch or the − / FIT / + buttons, and drag the empty table to move around.
- Together jigsaws keep score: pieces each of you placed (this puzzle and ever), who did more, "on a roll", and a day streak.
- You see each other's cursor (or finger) on the together jigsaw. Big puzzles and scores need migration `0015`.
- Games door: a jigsaw. Pick a photo from your device, choose how many pieces, and drag them into place. Play it alone, or together: the other person gets a notification and sees your pieces move live, and a piece one of you is holding can't be grabbed by the other. Needs migration `0014`. After choosing a photo you can pick its shape (as is, square, tall, wide), zoom and drag it to choose what gets cut, and the page shows whether the other person is on it right now. "Copy join link" gives a link anyone signed in can open to land in the puzzle.
- Opening a link while signed out now takes you to that page after you sign in, instead of the hub.
- Letters opened on 6 December, every year, show confetti and a birthday greeting.

### Changed

- Getting around is smoother everywhere: a page grows out of the tile or letter you tap and folds back into it, and lists you've already seen show straight away, scrolled where you left them.
- A bar at the bottom of Letters, Write and Games takes you to any section in one tap.
- Home: Letters is now the biggest tile and shows how many are waiting, Write shows new replies, and the page made for you has its own tile. Letters opens straight to the list.
- Letters and Write use the whole width on a laptop, with Random and "Open when" side by side. Shuffle hops across the letters before it opens one.
- On the writing page, Delete moved into Settings. The way back stays on screen while you read a long letter.
- **Breaking:** sent letters are final. Their words, title, banner, stickers, locks and notification text can no longer be changed. To fix one, unsend it (only possible until it's opened), edit it, and send it again.
- A sent letter on the writing page shows a preview of exactly what the reader sees, with its replies underneath.
- Opened letters can no longer be deleted.
- Notifications now go to whoever is signed in on a phone, and stop when you log out. Before, a phone kept getting the last account's notifications.

### Fixed

- Gold & Glory: your deeds open on the first tap.
- Gold & Glory: the turn note now sits above the dungeon master, so the last move stays readable after the turn passes.
- Notifications weren't being sent at all: the sender couldn't find the database address.
