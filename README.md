# Switchboard

<!-- pitch:start (made by npm run pitch from docs/headlines.json; edit that) -->

**One screen for everything that wants your attention: your AI coding agents, builds, email, Teams, calendar, bills and packages.**

Anything that needs you turns orange, and you can answer it right there without opening the other app. It runs on your own computer: your passwords and mail never pass through anyone else's server, and nothing is ever sent without your click.

**What makes it different**

- **Orange means it needs you.** An agent waiting for an answer, a build that failed, a reply you owe, a bill due, a late package, the chickens to feed: one board, one colour for "you". Everything else stays quiet, so a glance tells you whether you can keep working.
- **Your AI agents live inside it.** Claude Code, Codex, Gemini and local models run inside Switchboard, and a Claude session reads like a clean chat: its permission prompts and multiple-choice questions are buttons, messages queue while they work, any file they mention opens with a click, and the bar shows the model, how much context is used and what it has cost so far.
- **Your agents can talk back.** Switchboard is an MCP server, so the agents themselves can read your board: what needs you, how the builds are doing. A stuck agent puts a card on your board instead of sitting silently in a terminal, and one session can hand work to another.
- **Work finds the session it is about.** A Teams message or email about a project shows up beside the coding session for that project. One click puts it into what you send the agent, with who sent it and when. A notes page goes in the same way.
- **Reply without opening the other app.** Gmail, any other mail account, Teams, Outlook, Google Voice texts and your team's own end-to-end encrypted chat in one Inbox that reads like a chat app. Reply, archive or snooze from there, and close the dozen tabs: you still see everything.
- **Every computer, one board.** Sign in on each computer and every session shows on all of them. Open a session running on your desktop from your laptop and it is a chat there too, questions and all. Settings and notes follow you, end-to-end encrypted.
- **An AI that lives on your computer.** Hold Ctrl+Space and talk: Jarvis answers out loud and does it, from opening a session to setting a reminder. Or start a Local AI session in Sessions: the same model as an agent that runs commands, edits files, searches the web and makes documents, on its own instructions and yours, asking only before risky steps. It runs on your own graphics card, so it is free and nothing you say leaves the computer, and Switchboard loads and unloads it so it never sits on the card unused.
- **Private, light and yours.** One small local server, one SQLite file and a plain web page, using far less memory than the browser tabs and apps it replaces. No middleman server, no subscription, and nothing sent on your behalf: every email and message goes when you click.

The short version, with every feature listed and a 20-second demo for each of these: [docs/PITCH.md](docs/PITCH.md).

<!-- pitch:end -->

Built by Brett Boggs for his own day, starting November 2026. Now it's being
made to install and run for anyone.

---

## Why it exists

A normal working day means a browser with a dozen tabs, a mail client, Teams,
a calendar, GitHub's Actions page, a banking app, and several AI coding agents
in terminals. Each wants attention at a different time. That's a lot of RAM
and a lot of switching. The one thing you need to know, "what is waiting on me
right now?", is spread across all of them.

Switchboard pulls the useful part of each into a single page:

- **What needs you**, as cards: an agent waiting for an answer, a build that
  failed, a reply you owe, a reminder that came due, a package that is late.
- **Act without opening the other app**: reply to an email or Teams chat,
  answer an agent, re-run a failed build, approve a pull request.
- **Far less RAM.** Close the browser tabs and apps and you can still see
  everything. Switchboard is one small local server and one page.

Three principles shape every decision:

1. **Local first.** Switchboard runs on your computer (`127.0.0.1:4747`). Your
   accounts connect from your computer to their services. No one else's server
   sits in the middle or holds your passwords.
2. **You stay in charge.** Nothing is sent on your behalf automatically. Every
   email, reply or message goes when you click.
3. **Light and boring to run.** Node 22, one SQLite file, a plain HTML/CSS/JS
   page with no build step, and a handful of npm packages.

## What it does

| Area | What you get |
|---|---|
| **Home** | Where Switchboard opens: a greeting with the date and weather, one Ask Jarvis bar (type, or the mic to talk), what Jarvis last said, and every system as a card in one grid (needs you, sessions, inbox, calendar, AI plans, builds, money, notes, browser checks) with its number and top lines. Click a card and it zooms open into its full page; Esc or Home returns. A sidebar down the left holds search, what needs you, every page with its icon, every project, and Windows, Check now and Settings. One dark theme: smoky graphite panels, soft corners, plain words, a soft blue for focus, and orange only for what needs you. |
| **AI plans** | Your Claude plan's 5-hour and weekly limits on the Deck and Now, each as a small chart from the start of the window to its reset: how much is used, when it resets, and where your pace lands by then, in plain words ("On track, lands near 77%, room for 22% a day" or "Runs out about 7:20 PM at this pace"), plus what each day of the week used. A Claude session's bar on Sessions has a tiny gauge for each. It reads the numbers Claude Code already sends Switchboard with its status line, and Codex's from its own session logs, so there is nothing to connect; readings are kept on this computer for 35 days. Click the card for the **AI plans page**: a big chart of the window you can hover (with last week's line to compare), when in the week you use the plan, every past week and where it ended (a summary of each window is kept for good), the last four weeks day by day, your habits, and the sessions that took the most (put down to the session whose status line saw the jump). A tab for each plan; nothing leaves the computer. **Two Claude accounts** (a personal plan and a work Team plan, say, the second run with `CLAUDE_CONFIG_DIR`) are kept apart: each reading goes to the account whose setup folder the session runs under (found from the transcript path in Claude Code's status line, then that folder's `.claude.json`; only the account's ids, plan and organization name are read, never its token), so each has its own charts, history and forecast, called by its plan ("Claude Ultra", "Claude Team · Acme") or a name you give it with Rename on the AI plans page. A session's bar shows the gauges of the account it bills, with a small tag ("Ultra", "Team"). Jarvis: "how much Claude do I have left", "how's my work account". |
| **Jarvis** | The voice of Switchboard: the orb at the top of the sidebar on every page, and the Ask Jarvis bar on Home. Hold **Ctrl+Space** anywhere and talk (or click and type); let go and he answers out loud and does it. The common things work instantly with no AI at all: "go to builds", "what needs me", "open the switchboard session", "remind me tomorrow at 9 to call the bank", "add eggs to shopping". Anything else goes to a model on your own computer: Switchboard's own (see Local AI sessions), or else LM Studio, Ollama or llama.cpp, which can do anything Switchboard can: every action on the page is in one catalogue (`lib/jarvisactions.js`, about 200 of them: mail, calendar, money, notes, projects, files, settings, connections, checks, routines, tasks, sharing, updates, the network test), and he finds the one you mean by its words and runs it. Anything that removes or can't easily be undone waits for your yes; anything that would reach another person (a reply, a chat, a review, an invitation) he leaves for you to send. "Test my internet" runs the network test with no model and he says the result when it ends. He answers in under a second: the model's private "thinking" is switched off, the model loads while you are still holding the keys, and each sentence is spoken the moment it is written. Hold the keys again to stop him; two soft tones say he is listening and that he heard you. He can speak up unasked (Settings, General, Jarvis): when a session needs you or sessions finish, and a short morning brief on your first click of the day ("brief me" any time). He remembers: "remember that…" adds to a short card of facts about you (capped at about 400 words' worth so he stays quick), "forget…" takes out, "what did I say about…" searches the last 90 days of what was said, and a nightly tidy by the same local model keeps the card current, with every version kept for Undo (Settings, General, What Jarvis knows; his manner is set there too). It hears through talk to type and speaks with your browser's own voice. Free and private: the model runs on this computer and only 127.0.0.1 is ever asked. |
| **Calendar** | A month of everything on your connected calendars, with a day opened underneath: times, places, and which calendar. It opens from **Calendar** on Now's Today line (or G then C); it has no place on the rail. It reads the same calendars as Now (private links, or iCloud, Fastmail and Yahoo through your email account) and asks each only when you look, keeping the answer five minutes. **Google Calendar** signs in with one button (Sign in with Google, with Google's logo, on Settings, Connections, under Email and Calendars): Google's own page opens in a new tab, you pick the account you are already signed in to, and the same sign-in connects that account's Gmail too (no app password, which work and school accounts often may not make; Google lets you untick mail or calendars on its page). A computer without the app's Google key (a work laptop on its own Switchboard account) gets it from yours: Send sign-in key under Calendars on the computer that has it, then Use it on the other, over your private team chat; Switchboard keeps only a refresh token, locked on this computer, and never sees your password. Sign in more than one Google account (a personal one and a work Google Workspace one): **Add another Google account** under the first, then tick that account's calendars and put them in their own project; each account signs out on its own. Then **Add event**, and click an event to change or delete it; every change is your click on Save or Delete. Or type or say it in one line, in Ctrl K or to Jarvis: "lunch with Sam fri noon to my calendar", "meeting dentist tue 3-4pm", "schedule oil change tomorrow" (no time: all day), "add Mia's recital to the family calendar 11/20 6pm", "flight 12/3 6:15am for 3 hours". It goes on the calendar you name, else your own Google calendar, with no AI involved; Change one the same way: "move lunch with Sam to 1pm" (same day, same length), "reschedule dentist to thu 2-3pm", "move the recital to friday" (same time), "rename the dentist event to cleaning", "cancel lunch with Sam friday" (Ctrl K shows a Delete button, Jarvis asks and waits for your yes). Jarvis also answers "what's on my calendar tomorrow" and "am I free friday". A question is never added as an event. **It stays in sync with Google both ways:** a change here goes to Google at once and the board reads it back before answering; a change made on Google (your phone, the web) shows here within about a minute, as Google calendars are read every minute (links and other calendars every 10), and the Calendar page reads its month again when you come back to the window. When the same calendar is added twice (through Google and as an old private link), each event shows once, as the copy you can edit. Calendars added by link, iCloud or Fastmail stay read only for now. Repeating events: a change affects that one occurrence. For a copy of Switchboard to offer the Google button it needs the app's Google client: the id is in `lib/product.js`, the secret is read from `~/.config/switchboard/google-client.json` (`{"clientId", "clientSecret"}`, mode 0600) or `SWITCHBOARD_GOOGLE_CLIENT_SECRET`, and is not kept in the repository. |
| **Now** | Everything in flight as cards with one state each: needs you, working, waiting on someone else, done. Today's calendar, weather, packages. Until noon, a **morning rundown** at the top: the day in one sentence (meetings, what needs you, bills this week, packages, routines), four figures, the schedule beside the lists, and Read aloud with a voice on your computer. |
| **Sessions** | Claude Code, Codex, Gemini CLI, Aider or any command, running inside Switchboard in a real terminal (tmux on Linux and macOS, so sessions survive restarts). Grouped by repo, renamable, with a live state bar, one prompt with talk-to-type and images, and a queue: messages wait and go in when the agent is free. Sessions on your other computers show up too. Claude sessions (and Codex and local model sessions) open as a **chat**: the session's own transcript as a clean conversation with one message bar, tool calls folded to one line, what it is doing while it works, and its permission prompts and questions as buttons. **Find** (Ctrl F, or Find on the session's bar) searches the whole conversation, however long, not just what is loaded: type what you remember roughly (close spellings, other forms of a word and the start of one count) and the best matches list with who said it and when; Enter opens the chat right at one with the words lit up, Enter again goes to the next, scrolling down reads on and Back to latest returns. The index is a word list per transcript kept in memory (`lib/chatsearch.js`, `GET /api/terms/<id>/find?q=`), read once and then only what is added; nothing is written or sent anywhere. Jarvis: "find the token refresh in the website session". New session picks the model (Sonnet, Opus, Haiku, 1M context) and effort, remembered per folder; typing `/` in the message bar lists Claude's commands and the folder's skills with what each does, and `/model` opens Claude's picker as buttons; the session's bar reads its model, effort, context used and cost live ("Opus 5.5 · high · 39% · $0.42"). Files the agent names are links when they exist on this computer, in Chat and in Terminal view alike: a click shows a document as a page, code with the named line lit, or a picture, with Open (its own app) and Show in folder; pictures it sends show in the chat. A session on your other computer works too: that computer sends the file over, and Open stays on that computer. Only files in your home, temp or the session's folder, never keys or secrets, and a script is only ever shown in its folder, never run. Opt in (Settings, General): git status and the branch's pull request on each session's bar, and terminals drawn by the graphics card (WebGL). Under a session's messages, its project's notes (and those tied to its repo): Add to message puts a page, or one section of it, in what you are writing. While the repo has no notes page, **Make notes page** makes "(repo) - Notes" in the session's project, tied to the repo, and opens it (then Ctrl K note finds it); every later session in that repo shares it. Jot a line in the Notes box and it goes on that page as a checkbox. Only what is still open shows: a page or section with every checkbox ticked leaves the list, and Add brings in only the unticked lines. Messages beside a session likewise show only conversations waiting on you: one you answered, or brought into the session with Add, leaves until they write again. Jarvis ("note on the website session: ask about the tag", "new notes page for the website session") and the agent in the session (`switchboard_add_note`) can do the same. The folder picker for a new session lists your repos first, then folders that are not repos and agents' side copies in groups of their own; **New folder…** at the top makes one for something with no repo yet (a new client): a name, made in your code folder as a git repo (untick to skip), and if you tick it a private repo on your GitHub too, then the session starts there. |
| **Sessions, Builds** | GitHub Actions, live, in GitHub's colours: yellow glowing while a run goes, green passed, red failed, with jobs and the current step. Checks every 10 seconds while something runs. Each session shows its own repo's runs. Re-run failed jobs or cancel. |
| **Browser checks** (a tab on Sessions) | Opt in. A project's own Playwright tests, or "this page must load and show this text", run in a headless browser (no window, nothing to keep open) on a click or every hour, 6 hours or day. One line per check with its light. Click one to see what failed, with screenshots. A failure becomes a Needs-you card. A project's tests can run **signed in** to a site that needs it: you press Sign in, a normal browser window opens on your computer, and you sign in yourself on the site's own page (including any code or MFA). Give the address of the site you are testing: Done saves only once the window is back on that site, which is when its own sign-in tokens exist. Switchboard never sees, types or asks for a password, code or answer; it keeps only the browser's sign-in state in a file only your account can read (`~/.config/switchboard/auth/<check id>.json`, mode 0600), outside every project, never logged, never shown on the page or to an agent, and never sent anywhere. The test command gets its path in `SB_AUTH_STATE`, only for that check. If the sign-in runs out, the test prints a line with `SIGNIN_EXPIRED`; the check pauses (it never retries by itself) and a Needs-you card asks you to sign in again. Sign out, removing the check, or changing its folder or sign-in page deletes the file. Agents can add and read checks for you (they can name the sign-in page, but only you can sign in). `node scripts/setup.mjs browser` also gives your agents a headless Playwright MCP server. |
| **Inbox** | Conversations waiting on a reply from email (Gmail or any IMAP account), Google Voice texts and voicemail, Teams chats and Outlook, laid out like a mail app on one screen: folders on the left (Business, Personal, Teams, Drafts, Replied in the last 7 days, Tracking, Reading, and your team chats; **Teams** lists every Teams chat of the last 50, answered or not, so a chat you have dealt with is still one click away to read back or write in), the folder's list in the middle with two short lines per conversation and a small icon for where it came from, and the open conversation on the right: messages grouped by who sent them, day by day, links clickable, your reply box pinned at the bottom. It stays put while the board updates, and it is live: an open Teams chat is checked every 4 seconds while you can see it, mail on every mail check. Your reply shows at once and is confirmed when it has gone. Reply, archive, snooze, or bring one message into an agent session. Pictures people send show as pictures, in email, Google Voice texts, Outlook and Teams, and other attachments show with their name and size, to save; they come from the mail server or Microsoft when the conversation is opened and are kept in memory only. Paste, drop or attach pictures in a reply (email, Outlook, Teams) and they arrive as real pictures. Teams chats also show emoji reactions; hover a message to react. Teams does not let other apps see whether someone read a message, so there is no "seen". |
| **Mail tracking** (Inbox, Tracking; Settings, Connections) | Works with your own mail tracker (the open-source mail-tracker Worker on your Cloudflare account, the same one its Chrome extension and Gmail add-on use): type its address and paste an access token from its dashboard. Email you send or reply to from Switchboard carries its pixel and tracked links (a Track switch beside Send; the default is the tracker's own setting); it is registered with the tracker just before it goes, and if the tracker doesn't answer within 2.5 s it goes untracked, so a link never points at a tracker that doesn't know it. Inbox, Tracking lists what you sent: opened, clicked or not, and each open or click with the tracker's verdict (confirmed person, likely person, automated, or you) and its reasons, device and place; a new open by a person is a desktop alert (your tracker's ntfy push covers the phone). Mail you receive from people is checked by the tracker's detector: a sender who tracks you is marked **Tracks you** on the row, and a person doing it (not a newsletter) is an alert. Inbox shows mail as text, so a sender's tracker never loads when you read it here. Jarvis: "did Pat open my email", "who opened my emails". |
| **Drafts** | Your email drafts, including ones an assistant writes for you through your Gmail, show in Inbox: one that answers a conversation sits at the bottom of it, marked Draft; all of them are in Inbox, Drafts, and one for a new email opens on the right. **Edit** opens To, Cc, Subject and the text; **Send** sends it in its thread, **Save draft** puts the new version back in your Drafts (so Gmail on your phone shows the same), **Discard** moves it to your mail's Trash. Read from the Drafts folder with the rest of your mail; nothing is sent until you press Send. |
| **Notes** | A notebook: pages per project with a formatting toolbar like an email (headings, size, bold, italic, underline, strikethrough, bullets, numbers, checklists, quotes), a mic that types where the caret is, #tags, search, a calculator (end a line with `=`), lists you add to from Ctrl K, logs with totals, and `today …` for a timed line on the day's page. Send to session sends the bullet you are on (an arrow at its end), the bullets you selected, or the whole page (or a quick note) to a session: you see exactly what goes, can change it, and can add a line saying what to do with it. Plus quick notes (with a mic), reminders, to-dos, and chores that come back on their own ("trash every tue at 7pm"). A line you sent to a Claude Code session (Send to session, the queue, or pasted in) gets a small mark after it: sent to which session, then **Claude finished** once that session's turn ends. Finished only means the turn ended, so you tick it off yourself: click the mark, **Mark done** (a checklist line is ticked, any other line crossed out). Marks stay on this computer and are never saved into the note. |
| **Projects** (on the left) | Each client, business or part of life has its own page: what is in flight there, its conversations, sessions, notes and files (drop them on the page, any type up to 1 GB; they stay on this computer), and on the side what you do for them, the people with every email address and phone number they use (a work address and a Gmail on one person; **Merge with…** folds two rows that are the same person into one, keeping every address; mail and texts from any of them sort into that project; with everyone you have written to in that project's mail offered under Found in your mail: Add or Hide), and links to their site, its admin, the repo and anything else you open for them. To narrow a list to one project, use the picker at the top of Now, Sessions, Inbox, Money or Notes. **In this project**, at the top of each project's page, shows everything that belongs to it, by kind: repos and folders, people, addresses and Teams chats, and pages or single sections of pages. **Add to this project** searches everything Switchboard knows. Anything can belong to more than one project. A note can be tied to one repo, so it shows only beside that repo's sessions. **Unsorted**, under the projects on the left, lists the repos, folders, people and chats with no project yet, with the likely project to file each in one click. **Hide** takes clutter (folders that are not repos, a sender) out of every list and the session folder picker, without deleting anything; Show them brings it back. |
| **Dashboards** (a tab on each project's page) | A dashboard per project, set up for what it is: start from a template (a client's website, a product or business, just your numbers) and pick the tiles. **Analysis** says in words where things stand and what changed since the baseline; **Speed** loads the home page in a real browser as a phone on slow mobile and as a computer, three times each keeping the middle result, scored on Google Lighthouse's scale; **Site health** reads up to 150 pages from the sitemap and links (titles, descriptions, headings, thin pages, pictures without alt text, structured data, broken links, HTTPS); an **SEO score** out of 100 made of named parts (titles, descriptions, headings, alt text, depth, broken links, HTTPS/sitemap/robots, business details, phone speed); **AI search** scores how ready the site is for ChatGPT, Google's AI Overviews, Perplexity and Copilot (which AI search crawlers robots.txt lets in, business details as structured data, pages that answer real questions, readable without scripts, llms.txt), with readiness kept apart from whether they actually name the business (asked by hand each month and tracked as numbers); **Tracking and ads** shows whether Google Analytics, Tag Manager, Google Ads conversion tracking, the Meta pixel, Microsoft Ads and call tracking are installed, read from the page, its Tag Manager container and what the page really sent; **Fixes** lists what to fix, worst first, in plain words; **Your numbers** tracks anything typed in by hand with its date (a Google rating, reviews, leads, sales); **Google scores** adds Google PageSpeed's own numbers with a free key; **Work** counts the project's to-dos and what needs you. The first check is the **baseline**: every later reading shows its change from day one, which is the proof of work done for a client. The site is checked again on its own every week (or day, or month). **Make PDF** prints the report (summary, every number with baseline, now and change, charts over time, fixes, every page read, and how it was measured) into the project's Files; **CSV** has every reading. Jarvis can read any dashboard, run a check and make the report. Nothing needs an account: the site is read from outside, like a visitor. |
| **Client tab** (on a client project's page) | The consulting side of a client on one screen: stage (prospect, project, retainer, done), go-live date, the pipeline's next step and every open item with who it waits on; before and after scores (speed, LCP, accessibility, SEO, visits, reviews, leads) each with its date and source; owner quotes with how they came (text, email, screenshot) and whether each is cleared to publish; outcomes since launch; money (paid to date with receipts, retainer, what it saves them a year); accounts and who owns them; links to the live site, repo, case study and evidence; and a timeline. It reads your consulting folder (found in ~/dev/consulting or ~/consulting, or set on the tab): `clients/<name>/dashboard.json` for the facts, `PIPELINE.md` for stage and next step, and the notes beside them. Nothing is copied into Switchboard and nothing leaves the computer. Jarvis: "how are my clients doing", "how is client Acme doing". |
| **Books** (Inbox, Reading) | A library of books from archive.org that are free to download (public domain and open access; borrow-only lending-library books are copy-protected and refused): **Add book** searches archive.org or takes a book's link. A book opens on its own page scans where you left off, with an invisible layer of its words from archive.org's OCR on top (older scans too, whose words come in one file), the pages either side fetched ahead so a turn is instant, so you can drag across words to **highlight** them (four colours), add a **note**, **read from here** or copy; **B** bookmarks a page. Width (the default, so small print is readable), Page (two pages side by side like an open book when there is room), Text (the page as plain text in a book face), Night (dims the paper); arrow keys turn pages; ⤢ gives the book the whole width. Notes on the side: the title and author (tidied when archive.org's are a web address or a biography, and editable), shelf (reading, want to read, finished), tags, bookmarks, every highlight and note, each a click from its page. **Read aloud** reads a sentence at a time with the words lit, turns the page by itself and keeps going on other pages with a small player in the corner; or play the book's free **LibriVox** audiobook (volunteers' recordings on archive.org), chapter by chapter, where you stopped. Jarvis: "continue reading", "read to me", "stop reading", "where did I leave off", "bookmark this page". Privacy: page pictures and words are kept on this computer once read (so a page read once opens offline); archive.org sees which pages are fetched, as it would in its own reader; highlights and notes never leave this computer. |
| **Read-aloud voice** (Settings, Connections) | Piper, the open-source neural voice, running on this computer: free, offline once installed, nothing you read is sent anywhere. Install downloads Piper's own release from GitHub (about 25 MB) and one voice from its voice collection (60 to 145 MB; American and British, men and women) into Switchboard's data folder; Remove deletes it. **Jarvis speaks with it** switches Jarvis to the same voice. Without it, read aloud uses the computer's built-in voice. |
| **Reading** (a folder on Inbox) | News and blogs you follow (RSS and Atom; type a site and its feed is found, and a news page with no feed, such as anthropic.com/news, is watched for new article links instead), newest first, unread in bold, kept 30 days. Never on Now and never orange: reading is for when there is time. Only each post's title, link, date and a short plain-text summary are kept; a post's own HTML is never shown. |
| **Money** | Invoices you sent and are waiting on, bills and when they are due, payments in, card charges and receipts read from alert emails. **Recurring costs**: rent, hosting, software, insurance, each with how often and its project, totalled per month and per year and split by project (each project's page shows its own); charges in your email that come back like a subscription are offered with Add or Not recurring. No bank connection needed. |
| **Flips** (Money, Flips) | Things to buy and resell. **Is it a good buy?**: type what something is and its price, paste its link, or press the Check in Flips bookmark on any listing (ShopGoodwill, HiBid, a store), and it answers Good deal, Thin or Bad deal, with what it sells for on eBay, your profit after eBay's fee (13.6%, charged on tax too, plus $0.40), the shipping label, the site's buyer's premium, your sales tax and shipping in, and the most to pay or bid. Jarvis does it too ("is a Steam Deck for 250 a good deal?"). **Deals**: with no search words at all it sweeps whole eBay categories (graphics cards, consoles, headphones, camera lenses and cameras, power tools, tablets, drones, VR, LEGO; switch them in your buy box) between your lowest and top price, and prices every new listing by its eBay catalog product. Anything you name exactly is watched too, every ten minutes or so: new Buy It Now listings that ship, misspelled listings ("Milwalkee", "Nintedo") few buyers find, and auctions ending within three hours still under the most worth bidding. A deal leaves at least your least profit worth it ($25 by default) and a fifth of its cost, from a seller with some history, never parts, "as is", untested, a box or a bundle; a new one is an alert, on the phone too. "Sells for" comes from current listings of exactly that item (eBay's free keys cannot see sold prices), a third of the way up from the cheapest, and Sold prices opens eBay's own sold search to make sure. With your home ZIP, also eBay listings for pickup only within your drive, which few buyers bother with. **The radar** covers ShopGoodwill and HiBid too, which have no public API: save a search on each with email alerts on, and every item in each alert email is priced as it arrives; the Radar tab shows each source and when it last reported. Your buy box (searches, top price, least profit, drive) decides what alerts; a hot deal (twice your least profit, 40% or more) says so, and you can alert on hot deals only. Beside them, government surplus auctions (GSA) in the ZIP areas you would drive to; a new lot matching a search is an alert. It only reads listings: buying is always your click on the site. |
| **Flip log** (Money, Flip log) | What you bought to resell, from bought to listed to sold: the profit after eBay's fee and the label, the money still in what has not sold, and the usual days to sell. "I bought it" on a price check adds one. Kept on this computer. |
| **Local AI sessions: the local agent** (Sessions, New session, Agent: Local AI (Switchboard)) | The AI model on this computer, the same one Jarvis thinks with, as an agent that does the work, in the same Chat view as Claude (`bin/localagent.mjs`, Nov 15 2026). Pick its folder on New session (or Home folder). Its tools have Claude Code's names and inputs, so the Chat view shows them the same way: **Bash** runs a command in a real terminal of its own, shown live, where you type a sudo password, an ssh question or a serial console's input; a `cd` carries to the next command; long ones (servers, monitors, log tails) run in the background and are read with **BashOutput** and stopped with **KillShell**. **Read** (numbered lines, folders, PDFs' text, pictures when the model sees them), **Write**, **Edit** (exact text, there once), **Glob** and **Grep** work on files in plain Node, so no extra programs are needed. **WebSearch** asks DuckDuckGo's plain page (no key, nothing paid) and **WebFetch** reads a page, PDF or text file as text. **MakeDocument** makes Word, PDF, OpenDocument and RTF files from Markdown or HTML, and xlsx, ods and csv spreadsheets from rows, through LibreOffice run hidden (it says so when LibreOffice is missing; .html and .md need nothing). **TodoWrite** keeps a to-do list on screen for a long job. **SwitchboardFind** and **SwitchboardRun** give it everything Switchboard can do, through the same catalogue and checks as Jarvis (`lib/jarvisapi.js`): sends to people stay your click. **Its instructions are Switchboard's own** (`lib/agentprompt.js`: short, plain, nothing from any AI company's harness), then yours from Settings, Connections, Local AI models, then a folder's AGENTS.md or CLAUDE.md. **It asks only before risky steps** (`lib/agentrisk.js`): sudo, writing firmware (fastboot flash, esptool write-flash, avrdude, flashrom, dfu-util, sysupgrade, adb sideload and others), writing a disk (dd, mkfs, partitioning), bulk deletes (rm -r or -f, globs, absolute paths), throwing away git history, stopping services, rebooting, killing programs, installing or removing packages, piping a script from the web into a shell, and writing files outside your home folder (the temp folder is fine) or in your keys and start-up files. The same words inside an ssh or adb command count too. The question is drawn the way Claude Code draws its own, so the Chat view shows Yes, Yes and don't ask again for that kind this session, and No as buttons; a No stops it until you say what to do instead. It is a net for honest mistakes, not a sandbox. Sessions shows it Working, Needs you while it asks, and Your turn when done (`/api/ai/agent/state`). **Memory:** the model holds 32k tokens; output is cut to its start and end as it comes in, and near the edge older output is shortened; then, while the model can grow (32k, 64k, 128k), it asks in the chat whether to summarize or give it more memory (the model loads again at the next size, about a minute, writing slower until it unloads, when it is back to the usual size; with no answer in 2 minutes it grows once, then summarizes from there; `/grow` does it now, `POST /api/ai/grow`). **The handoff:** the model writes a note for itself, building on the last one (what is done, learned, where it stands, the next steps), and with it go, word for word, every request you made in the chat, its to-do list and the notes it keeps with its **Note** tool (an address, a version, a cause), all read back from the log so nothing is lost to a summary of a summary (`lib/agentmemory.js`; `/compact` hands off now). The Chat view shows each handoff as a note, and `/usage` counts them. **Seeing it:** a status line under its prompt shows memory used out of the model's size, where it will summarize, how fast it last wrote, and the graphics card's memory; the readout while it works shows memory too, the session bar shows memory and speed, and `/usage` (or `/context`) breaks memory down by part (instructions, tool descriptions, summary, your messages, its replies, tool results) with the last step's and the session's reading, reused and writing counts and speeds (`lib/agentusage.js`). The sizes are the agent's own estimate, corrected after every step by the model server's real count. **Running for hours:** when the model drops out (reloading, Switchboard restarting, a dropped connection, or six minutes without a word), the agent waits and asks again, longer each time up to a minute between tries, for up to an hour (Esc stops it); memory that fills is summarized, and summarized again if need be; a reopened session first shortens old output, and if the job had stopped part way it carries on by itself (`lib/agentrecover.js`). It takes up to 2,000 steps per request. On Linux the model runs in its own systemd scope, like tmux, so restarting Switchboard leaves it loaded and Switchboard takes it back over. Keys: Enter sends, Shift+Enter a new line, Esc or Ctrl+C stops it, a message typed while it works waits its turn, Ctrl+D ends; `/help` lists them. The log is in Claude's transcript shape, so past chats show under it to carry on (in the folder it was last in), Delete (or Delete all) removes them, and they clear themselves 30 days after their last message. Removing is wiping: the file is written over with zeros, then deleted (best effort on a solid-state drive; only disk encryption makes it certain). **Confidential:** Mark confidential (for the open chat) or the lock on a past one moves that chat to its own folder (`chats/private` in Switchboard's data folder), which Switchboard adds to Déjà Dup's folders to ignore (Time Machine's exclusions on a Mac); unmarked chats are backed up as before. An open chat that is marked keeps writing through a pointer left at its old path, which goes once the chat ends. **The model:** Switchboard runs it itself with llama.cpp's engine (`llama-server`, the one LM Studio or Bionic brings; nothing new is installed), from the GGUF files in LM Studio's models folder: the biggest one by default, any other in Settings, Connections, Local AI models, with its memory size and idle minutes. One loaded copy is shared by Jarvis and every session, and there is one model on the graphics card at a time: before it loads, models LM Studio or Bionic hold are unloaded; other programs on the card are left alone and named. The settings were measured on a 12 GB card with Qwen3.6 35B A3B: it sizes itself to the card's free memory (the rest runs from system memory), big batches read a long prompt about 3.5 times faster, and a 32k memory keeps it near 57 tokens a second (64k and 128k are offered, slower). It loads with the first message (6 to 15 seconds), unloads after 10 idle minutes (5 to 60), never while answering, and the session bar shows whether it is loaded, with Unload. The engine runs with `--metrics`, so the Local AI models card shows its average writing speed since it loaded. The paperclip sends pictures when the model has a picture reader; Think first in the message bar lets it think before each step (slower, better on hard jobs). The agent talks to the model through Switchboard's `/api/ai/v1` routes (OpenAI-style, localhost only). Tested on Linux; on macOS and Windows it is unverified (Windows runs commands in PowerShell). Jarvis: "load qwen", "unload models", "what models are loaded". |
| **Local AI models** (Settings, Connections) | Run models on this computer with Ollama: install it, get a starter model and start it as a session (New session, Agent: Local model), all from Switchboard. Private, free, works offline. If you use LM Studio, the models you downloaded there start as sessions too (Agent: Local model (LM Studio)). A local model session reads like a chat, the same as a Claude session: Switchboard's own small chat program (`bin/localchat.mjs`) talks to the model through Ollama's or LM Studio's server on this computer, starts that server if it is not running, keeps the conversation in a file in Switchboard's data folder, and the terminal shows it too. llama.cpp's server and Jan are listed when they run. Only `127.0.0.1` is ever asked. The card also lists what LM Studio has loaded right now, and models another app such as Bionic holds, with Unload and Unload all to free the graphics card: Jarvis's own model unloads itself after a few idle minutes, and a model you loaded yourself stays until you press Unload (or say "unload models"). |
| **System monitor** (Settings, System) | How busy this computer is, live: processor (and each thread), memory split into in use, cached and free, graphics, network speed, storage left, temperatures and fans where the computer shares them (on an MSI board each fan by its plug: Processor fan, Pump, Case fan 1; on Linux the board's fan chip needs its driver loaded once: `pkexec modprobe nct6683`), and the apps using the most (grouped, sortable, searchable, with the video memory each holds). A line at the top says in words what is straining ("Memory is 93% full; Chrome holds 6.0 GB"), and names anything big sitting idle with an End button. On Linux each app is labelled Safe to end, Ask first or Keep, and a click opens its processes: what each one is, which session or folder it belongs to, how long it has been open, its ports, and End (polite first, Force end if it will not close; never the system's or another user's). Jarvis can too: "what's using my memory", "end comfyui". Charts keep two minutes. Linux, macOS and Windows; it reads numbers only while it is open, keeps no history, sends nothing, and never asks for admin rights. |
| **Govee lights** (the Lights page) | The Govee lights in your room, on their own page: a tile per light (and one for all of them) glowing in its colour, with on/off, brightness, whites from warm to cool, colour swatches and a picker for any colour; click a light's name to rename it. **Scenes**: Day, Evening, Night (red) and Off, plus any look saved from how the lights are now. **Schedule**: times of day that put a scene on, every day or chosen days, each with its own switch (Day at 7 and Night at 9:30 come set up but off); Switchboard runs it while it is on. By voice too ("lights red", "lights off", "dim the lights to 30", "night mode"). Switchboard talks to the lights directly on your home network through Govee's own LAN control: no Govee account, no cloud, no key. Turn on LAN Control for each light in the Govee app (the light, Settings), then Find lights. They answer on UDP port 4002, so a computer with a firewall has to let them through (Linux with ufw: `pkexec ufw allow from <light's address> to any port 4002 proto udp`). Switchboard asks them how they are once a minute and only reads answers from lights it found. |
| **Claude Code setup** (Settings, Connections, Claude Code) | When Claude Code is not on a computer, its card has Install and Why not?. Install runs Anthropic's own installer (`irm https://claude.ai/install.ps1 \| iex` on Windows, `curl -fsSL https://claude.ai/install.sh \| bash` elsewhere; Install with npm when only npm's registry can be reached) as you, under your own policies, and shows what it said. Why not? checks each thing that usually stops it and says what to do: whether it is already installed somewhere the PATH does not reach yet (a fresh install only reaches new windows, so Switchboard finds it in `~/.local/bin` or npm's folder and uses it at once, no restart), Git for Windows (Claude Code on Windows needs its bash; Install Git uses winget), whether Anthropic's download and npm can be reached (no internet, a company firewall, a proxy, a company certificate that inspects secure traffic), and whether it is signed in. A failed install becomes a problem report. Nothing gets around a company's rules: when IT blocks it, it says what to ask them for. Jarvis: "why won't Claude Code install". |
| **Report a problem** (Report, at the foot of the sidebar; Settings, System) | Say what went wrong in your own words and it is saved with what is needed to fix it: which computer and system, the Switchboard version, the page, and the server's recent warnings and errors. Errors the page or the server hit are reported on their own too (once an hour per error, so a repeating one does not fill the list), and an error's line at the bottom has Report to add what you were doing. Every report goes to your account's other computers through the same encrypted link sessions use, so a problem on a work laptop shows on your main computer (Settings, System, Problem reports), where it can be fixed; one made while nothing else is online goes when another computer is. A computer signed in to a different account (a work account on a work laptop) can also send its reports to the owner of a project shared with it: tick that owner under Problem reports (off until you do, since a report carries logs); they go over your private one-to-one team chat, sealed for the two of you, and never show as messages. Nothing is sent anywhere else, and there is no outside service. Jarvis: "what problems were reported". |
| **Network test** (Settings, System; Test speed on the monitor) | A speed test built in. One click measures download and upload on 8 connections at once (10 s each, the first 3 s of TCP finding its speed left out), latency and jitter with the line quiet, packet loss, and bufferbloat: how far latency rises while the line is full, graded A+ to F, which is what makes calls stutter while someone downloads. Every ping is drawn as a dot, so you can see it. It pings your router too, so a slow result can be put down to Wi-Fi or to the internet beyond, and notes when the cable to your router caps the result. Then what it is good for in plain words (4K video, calls, games, how long 50 GB takes) and every past test, kept on this computer. It runs from Switchboard's server against Cloudflare's public speed test (free, no account, the nearest of its cities), not in the browser, so the browser's limits never show in the numbers. Router, Wi-Fi and packet-loss readings are Linux first. |
| **Files and pictures** | Drop, paste or pick any file: into a session's message bar (it goes to the agent as the file's location, so Claude Code and Codex can open pictures, PDFs, spreadsheets or code), onto a session's terminal (its location is typed at the cursor), into a note (a picture shows in the page, anything else is a link), or onto a project's page. Up to 1 GB each, written straight to disk. They stay on the computer they were added on: synced notes show a picture only there. A click on a project's file or a file link in a note (a double-click on a picture in a note) opens it inside Switchboard: pictures full size, PDFs in the browser's PDF viewer, text and Markdown as a page, with ‹ › through the files beside it, Download, Copy picture or text, Open in its own app, Show in folder, and **Move or copy** to any project's Files, into any note, or to a session (its agent is told where the file is). Web pages, SVGs and every other type are never shown as a page: they open in their own app or download, so a dropped web page cannot run in Switchboard. |
| **Keyboard** | `?` lists every shortcut; G then a letter goes to a page (G I for Inbox); `,` opens Settings. In the Switchboard app, Ctrl+Q quits it like any app (Cmd+Q on a Mac); your sessions keep running. In a Claude session's terminal, Shift+Enter starts a new line and Ctrl+Enter sends now, even while Claude is working (the keys Claude Code itself uses: Ctrl+J, and Ctrl+X Ctrl+S). |
| **Ctrl K** | Search everything, and type it once. A few letters find sessions (on every computer), people on your projects' pages, emails (any age, from people) and Teams chats, calendar events (a month back, two ahead), money (bills, invoices, payments, charges and receipts), notebook pages, notes, reminders, projects, and Switchboard's own features ("monitor" finds the System monitor); arrow down and Enter opens one. It searches only what is already on this computer. Or type `remind fri 9am call the bank`, `bill rent 1200 on the 1st`, `todo send the proposal by thu`, or anything else as a note. The mic beside the box lets you say it instead. |
| **Your agents can use it** | Switchboard is an MCP server, so your coding agents (Claude Code and Codex today, Gemini CLI too) can see what needs you, put a needs-you card on your board when they are blocked, read build status, and run other sessions for you: one session you talk to can start others, give them work, read their answers and end them when done. |
| **Every computer** | An optional end-to-end encrypted account links your computers. Your settings and notes follow you, and you can use a session running on one computer from another. |
| **Web board** | A full Switchboard in a browser at your own domain, with nothing to install: your own projects, notes and to-dos, your Teams, Outlook and GitHub, and the projects shared with you, all end to end encrypted and opened in the browser. |
| **Team chat** | A chat for each shared project and one-to-one chats with the people you share a project with, in the Inbox like any conversation (each is a folder on the left of Inbox, under Team chat). Things Teams cannot give us: who has seen each message, who is typing, edit and delete your own (everyone sees "edited"), reply to a message, @mention someone (an alert, and a push to their phone saying only "A teammate wrote to you."), and pin a message for everyone. Pictures too. End to end encrypted (see Your Switchboard account, below). |
| **Team and shared projects** | Settings, Team: invite someone once by email (they need not have Switchboard yet; the link makes their account and puts them in), pick which of your projects they are in, and for each kind (pages, to-dos, repos, activity, About card) None, See or Edit. Admins can invite too. Repos open in Codespaces, as a ZIP, on GitHub, or clone to their computer with their own sign-in. End to end encrypted; never mail, terminals or sign-ins (see Your Switchboard account, below). |

## What it connects to, and how

Each connection runs from your computer, straight to the service.

| Source | How | How often | Reads / writes | You need |
|---|---|---|---|---|
| Claude Code | Hooks in `~/.claude/settings.json` post each event to Switchboard (`bin/hook.sh`, never blocks Claude) | Instantly | Reads state | Nothing (added by setup) |
| Codex, Gemini CLI, others | Runs their own program in a terminal, counted busy while it prints | Live | Types your messages in | Each signed in with your own account |
| GitHub | The `gh` CLI | Every 2 min; every 10 s while a run goes; 20 s for repos sessions work in | Reads runs and review requests; re-run, cancel, approve, merge on click | `gh auth login` |
| Email (Gmail, iCloud, Fastmail, Yahoo, most others) | Gmail and Google Workspace: **Sign in with Google** (IMAP and SMTP with Google's token, XOAUTH2; the same sign-in connects the calendars). Others: IMAP with an app password, server found from the address | Every 90 s | Reads. Replies, archives and sends when you click | Google: a refresh token, locked on this computer. Others: an app password per account |
| Google Voice | Voice forwards texts, voicemail and missed calls to Gmail | With mail | Reads. Replies by text when you click | "Forward to email" on in Voice |
| Teams and Outlook | Microsoft Graph, signed in with Microsoft | Every 30 s, and an open Teams chat every 4 s while the page is visible (30 s when hidden) | Reads. Replies and archives when you click | A Microsoft 365 account (see below) |
| Calendars | Private calendar links (ICS): Google, Outlook, iCloud, any. iCloud, Fastmail and Yahoo also straight from the email account (CalDAV): tick the calendars, no link | Every 10 min | Reads | The private link, or the mail's app password (sent only over https to that provider) |
| Granola | Sign in with Granola on its own page (any plan, the free one too): Granola's MCP server (mcp.granola.ai), OAuth with no secret, the sign-in token locked on disk with this computer's key. On Granola's Business plan an API key (public-api.granola.ai) works instead | Every 10 min (notes changed since the last look; the first look goes back 30 days, all the free plan shows) | Reads only: each meeting's summary, attendees and your own notes, as a page in Notes in the project it belongs to: a Granola folder named like the project, else the people in it (your address rules), else its title, else Personal; move any page to any project. Only Granola's list and read tools are ever called; never the transcript; nothing goes back to Granola | A Granola account |
| Todoist | Todoist's API v1 with your personal API token (Todoist, Settings, Integrations, Developer); the token is locked on disk with this computer's key | Every 5 min | Reads tasks due today or overdue. Closes one when you click Done | A Todoist account (free) |
| Trello | Trello's REST API with an API key (trello.com/power-ups/admin) and a token you allow on Trello's own page; both locked on disk | Every 5 min | Reads cards on your boards with a due date of today or earlier, not complete. Marks the due date complete when you click Done | A Trello account (free) |
| Asana | Asana's API with a personal access token (app.asana.com/0/my-apps); locked on disk | Every 5 min | Reads open tasks assigned to you, due today or earlier, in each workspace. Completes one when you click Done | An Asana account (free) |
| Notion | Notion's API with an internal integration's secret (notion.so/my-integrations), locked on disk; Notion only lets it see the databases you share with it | Every 5 min | Reads pages in your task database with a date of today or earlier and not done (a Done checkbox, or a status in the Complete group). Sets it done when you click Done | A Notion account (free) |
| Websites (Dashboards) | Plain web requests to the site you give a project's dashboard, as a browser would (it says it is Switchboard), two at a time with pauses and waiting whenever the site says slow down, its public Tag Manager container, and a headless Chromium on this computer for speed; Google PageSpeed Insights only with your free key | On a click, then each week (or day or month) as set | Reads public pages only | Nothing; a free PageSpeed key for Google's own scores |
| eBay (Flips) | eBay's Browse API with your own free developer keys (developer.ebay.com, the Production App ID and Cert ID), locked on disk | About every 5 min, one search per word, and every third look its misspellings and auctions ending soon; the price for each word every 6 h; spaced to stay under 4,000 of eBay's free 5,000 calls a day | Reads public listings only; cannot buy, bid or see any account | A free eBay developer account |
| Auction alert emails (Flips) | Your own Gmail, already connected: the alert emails ShopGoodwill and HiBid send for the searches you save there | Every 10 min, new alert emails only; their items priced on eBay | Read on this computer; nothing is fetched from the auction sites | Saved searches with email alerts on each site |
| GSA Auctions (Flips) | The federal government's public auctions API (api.gsa.gov), with a free api.data.gov key or the shared demo key | Every 30 min, only once ZIP areas are set | Reads public lots | Nothing |
| Weather | Open-Meteo forecast and US National Weather Service warnings, free, no key | Every 30 min | Reads | A town or ZIP |
| Packages | Shipping emails already in your mail | With mail | Reads | Nothing |
| Card charges, receipts | Bank alert emails and receipts already in your mail | With mail | Reads | Alerts on in your bank's app |
| Webhooks | A private link per webhook that IFTTT, Zapier, Home Assistant or a script posts to | When they post | Puts items on the board | Make one in Settings |
| Open windows | wmctrl/xdotool (Linux), System Events (macOS), PowerShell (Windows) | Every few seconds | Lists, brings one to the front | Nothing |

## How it works

```
 your computer ────────────────────────────────────────────────────────────┐
                                                                           │
  browser page / app window  ◄──── http + server-sent events ────┐         │
  (public/index.html, js/*)                                      │         │
                                                       ┌─────────┴───────┐ │
  Claude Code ── hooks (bin/hook.sh) ────────────────► │  server.js      │ │
  Codex, Gemini … in tmux ◄── terminals.js ──────────► │  127.0.0.1:4747 │ │
  any agent ── MCP (bin/mcp.mjs, stdio) ─────────────► │  lib/routes/*   │ │
                                                       │  lib/* pollers  │ │
                                                       └──┬──────────┬───┘ │
                       SQLite (one file, secrets locked   │          │     │
                       with a key in the OS keychain) ◄───┘          │     │
 ────────────────────────────────────────────────────────────────────┼─────┘
                                                                     │
      straight to each service: IMAP, Microsoft Graph, GitHub (gh), ICS, Open-Meteo
                                                                     │
      optional: the sync service (Cloudflare Worker) ◄───────────────┘
      holds only encrypted data, links your computers (and later your phone)
```

- **The server** (`server.js`) does the security checks, holds the board state
  and runs background work. Each area of the API is one file in
  `lib/routes/`. Each connection or service is one file in `lib/`.
- **The page** is plain scripts in `public/js/`, one file per area, loaded in
  order by `public/index.html`. There is no build step.
- **Live updates:** the server tells the page "something changed" over
  server-sent events, and the page fetches the board again. Nothing polls the
  page. The Chat view gets its own small "chat" event when the transcript it
  shows grows (the server watches that one file), and then reads only the new
  bytes.
- **Sessions** are real terminals: each agent runs in its own tmux session
  (`sb-<folder>`, so `tmux attach -t sb-<folder>` works from any terminal),
  shown in the page through xterm.js over a WebSocket. On Windows they run
  directly in a pty.
- **Updates:** a git-checkout install checks GitHub every half hour.
  **Update ready** pulls, installs, restarts (exit code 75 tells the
  supervisor to start it again) and reloads the page. tmux sessions keep running.
  In the app, the app asks GitHub Releases every half hour and tells the server
  what it found, so the same **Update ready** button shows; a click downloads
  the new version, then the app restarts on it. Settings, About has **Check for
  updates** and a switch to install updates on their own when no agent
  is working (and, without tmux, when no session is open): on by default
  everywhere, at start and every half hour; a git checkout also waits while it
  has edits of its own, so nothing being worked on is overwritten. After an update the page says once
  "Switchboard is updated to x.y.z". Each tagged release is
  published by itself once every installer has built.
- **OS-specific code** lives only in `lib/desktop.js`, `lib/terminals.js`,
  `lib/sysprobe.js` (the System monitor) and `scripts/setup.mjs`. Everything else is the same on Linux, macOS and Windows.

## Privacy and security

- **Only your computer can use it.** The server listens on `127.0.0.1` only.
  Every request must come with the Host `127.0.0.1` or `localhost`, and every
  change needs an `X-Switchboard: 1` header, so a web page open in your browser
  cannot drive it. The page has a strict Content Security Policy, and loads
  nothing from Google or any other third party: its typefaces ship with it.
- **Secrets are locked on disk.** Passwords, tokens and private calendar links
  are encrypted in the SQLite file with a key kept in the operating system's
  keychain (Linux Secret Service, macOS Keychain, Windows DPAPI).
- **Dashboards read only what is public.** A website check reads the site as
  any visitor would and keeps what it found in this computer's own tables (not
  synced); the speed test's browser starts in a throwaway profile and is
  closed after it; a site's own firewall turning it away is reported, not
  worked around. Reports and CSVs go only where you put them.
- **Jarvis and Local AI sessions stay on this computer.** Jarvis's quick commands use no model. Anything
  else goes to a model running locally (Switchboard's own engine on 127.0.0.1
  with a key made fresh at each start, or LM Studio, Ollama or llama.cpp);
  a Local AI session's conversation is a file in Switchboard's data folder, wiped when deleted and kept out of backups when marked confidential; what you say is never sent to an online AI. The local agent reaches the internet only through its web tools, when it chooses to: a search sends the words to DuckDuckGo, and reading a page fetches it from this computer like a browser would; its commands do whatever they do, which is why risky ones wait for your yes. Jarvis's tools are
  Switchboard's own API, with the same checks as the page: it can do anything
  the page can, asks before anything that removes, and never sends mail or
  messages to people. What it remembers (its card of facts, and a log
  of what was said, kept 90 days) is in Switchboard's database on this
  computer; Settings shows the card, to edit or undo.
- **Sync is end-to-end encrypted.** Your password makes two keys on your
  computer: one signs in, the other locks your data before it leaves. The sync
  service (`sync-worker/`, a Cloudflare Worker with D1) only ever stores
  ciphertext. Nobody, including whoever runs the service, can read it.
  **Forgot password?** takes a one-time code, from whoever runs a shared
  project you are in (or by email, if the service is set up to send it); with
  it you set a new password. The service cannot unlock the old
  copy, so it clears it and signs out your computers, and each one sends its own
  copy up again, locked with the new password, when you sign in on it.
- **Webhook messages coming in from the internet** are sealed by the sync
  service to that webhook's own public key, so the service cannot read them.
- **Transcripts stay put.** The Chat view reads Claude Code's own transcript
  files on your computer (`~/.claude/projects/…`) by byte range and sends
  nothing anywhere. Viewing a session from your other computer, the part on
  screen goes to it sealed with your account key, like its terminal does, and
  only when that computer shares its sessions. Text is drawn as plain text, never as HTML. Answering a
  question from the chat presses only arrow keys and Enter in that session,
  and only after a click.
- **The agent tools leave your mail out.** The MCP tools cover the board, your
  sessions and their builds and checks; mail, chats and money are not offered
  to agents on purpose. (A program running as you on this computer can still
  ask the local server, as the page does: Switchboard trusts your own user
  account, like any app on your computer.)
- **Mail tracking talks only to your own tracker.** Its address and token are
  locked like other secrets. For a tracked send it gets the subject, the
  recipients' addresses and the links; for mail you receive from people, the
  sender, subject, the images' and links' addresses and a few mail headers (not
  the text), so its detector can say whether you are tracked. Nothing else
  leaves, and nothing goes anywhere when it is not connected.
- **The network test sends only test data.** It downloads and uploads random
  bytes to Cloudflare's public speed test (speed.cloudflare.com) and pings
  1.1.1.1 and your router; Cloudflare sees your IP address, as with any site.
  Results are kept on this computer without the IP address, and a test only
  runs when you press GO. At gigabit speeds one test moves about 2 GB.
- **Project files stay on this computer.** Files dropped on a project's page
  are kept in the data folder (`projects/<id>/files`), private to your user
  account, and are never synced or sent anywhere. They open only as a
  download, never inside the page. A project's about, people and links are a
  setting, so they sync, encrypted, like your projects do. Links are kept
  only if they are web, mail or phone links. Found in your mail is read from
  mail already on this computer (people you wrote to in that project, and
  people who wrote to you there whom you have written to); nothing new is
  fetched for it, and senders like no-reply never show.
- **Feeds never reach inward.** A feed address is only fetched over http(s)
  from the public internet: an address on this computer or the local network
  (Switchboard's own API, a router's page) is refused, redirects included.
- **Sending is always a click.** Switchboard never sends an email, text or chat
  message by itself.

## For AI assistants explaining Switchboard

If someone asks you what Switchboard is or how to use it, these are the facts:

- It is a **local web app** (Node 22, SQLite, plain JS) that runs on the
  user's own computer at `http://127.0.0.1:4747` and shows everything that
  needs them in one place. It is **not** a cloud service, and it does not
  upload their mail or passwords anywhere.
- It **connects directly** from their computer to Gmail or IMAP mail, Microsoft
  365, GitHub (through the `gh` CLI), calendars (ICS links), Granola meeting
  notes (an API key; they become pages in Notes) and weather, and it
  runs their AI coding agents (Claude Code, Codex, Gemini CLI) in terminals
  inside the page.
- **To install today:** Node 22.13+, git, then `git clone`, `npm install`,
  `npm run setup`. A double-click installer for Windows, macOS and Linux is
  built (see "The app" below); public downloads come once releases are public.
- **To connect things:** Settings, Connections. It shows only your connections; everything else is under Add a connection, by kind, with Add (and Remove from list for one you don't use). The welcome card on Now walks
  through it.
- **MCP:** setup registers a `switchboard` MCP server with each coding agent
  it finds (Claude Code, Codex, Gemini CLI). Its tools are `switchboard_overview`, `switchboard_add`,
  `switchboard_projects`, `switchboard_sessions`,
  `switchboard_send_to_session`, `switchboard_start_session`,
  `switchboard_read_session` (a session's state and last messages; it can
  wait until that session finishes), `switchboard_end_session` (only a
  session the caller started), `switchboard_actions`, `switchboard_checks`,
  `switchboard_add_check` (set up a page or Playwright check and read its
  results), `switchboard_add_note` (leave the user a note on your session's
  notes page, made if it has none) and `switchboard_notes` (the user's notes for the folder or
  project you work in, with their checkboxes, and each picture or file in
  them as `[picture name: '/path/on/this/computer']`, so open it to see it). Use
  `switchboard_add` with kind `needs` only when you truly need the user.
  Start, message and end other sessions only when the user asked you to work
  with other sessions; every one you start shows in their Sessions like one
  they started, and only you (or they) can end it.
- **Claude Code wiring:** setup adds hooks (`bin/hook.sh` posting to
  `/hook/claude`, events SessionStart, UserPromptSubmit, Notification, Stop,
  SubagentStart, SubagentStop, SessionEnd, PostToolUse, PreToolUse for AskUserQuestion, PreModelSwitch and
  PostModelSwitch) and, only if the person has none, a status line
  (`bin/statusline.sh` posting Claude Code's status JSON to
  `/hook/claude/status`), which is where a session's model, effort, context
  used and cost on the Sessions bar come from. Both scripts print nothing,
  time out after a second and always exit 0.
- **Rules for agents working on this repo** are in [AGENTS.md](AGENTS.md).
  Plans and their status are in [docs/ROADMAP.md](docs/ROADMAP.md).

## Install

You need **Node 22.13 or newer** (nodejs.org) and **git**; on Linux also
`build-essential` and `python3`, so the terminal library (`node-pty`) can
compile. Optional: **Claude
Code** or another agent, the **GitHub CLI** (`gh auth login`), and on macOS
**tmux** (`brew install tmux`) so sessions survive restarts.

```sh
git clone -b stable https://github.com/brettmboggs/switchboard-app.git
cd switchboard-app
npm install
npm run setup
```

`-b stable` means updates come from releases (the Stable channel); leave it
out, or pick Latest in Settings, General, About, to get every change as it
lands. Settings, General, About shows the version you have.

`npm run setup` adds the Claude Code hooks, registers the MCP server with each
agent installed, starts Switchboard, makes it start at login, and adds a
launcher:

| | Starts at login with | Launcher | Logs |
|---|---|---|---|
| Linux | systemd user service | app menu | `journalctl --user -u switchboard -f` |
| macOS | launchd agent | `~/Applications/Switchboard.app` | `~/Library/Logs/switchboard.log` |
| Windows | hidden starter in the Startup folder (`bin/run.mjs`) | Start menu | none yet |

Then open Switchboard: the welcome walks through projects and connections.
To take it all back out, use **Settings, General, Remove Switchboard** (or
`npm run uninstall`). It removes the Claude Code hooks and status line,
Switchboard's tools in each coding agent, the headless browser, the launcher and
start at login. It leaves your own settings alone (the first setup also keeps a copy of
your Claude settings at `~/.claude/settings.json.before-switchboard`). A tick
box also deletes your data: the data folder and this computer's keychain entry.
In the app, **Quit and finish** does the last step; then drag the app to the
Trash. On Windows the installed app is also in Add or remove programs.
`node scripts/setup.mjs voice` installs private talk-to-type (whisper.cpp,
on this computer only).

Platform status: built and used daily on **Linux** (Mint, X11). **macOS** and
**Windows** paths exist and are being verified.

- **macOS:** the window list uses System Events. The first time, allow control
  of your computer for the app running Switchboard (System Settings, Privacy &
  Security, Accessibility). Everything else works without it.
- **Windows:** sessions run without tmux, so a session ends when Switchboard
  restarts or updates. Their screen is read through a headless terminal
  (`@xterm/headless`), so Claude's questions (trust this folder, permissions)
  still show in the Chat view as buttons; the same goes for a Mac without tmux. A work laptop may block Node or startup scripts, and
  only its IT can change that.

## The app (no terminal)

Or download the installer for your computer from the
[Releases page](https://github.com/brettmboggs/switchboard-app/releases) (Windows
`.exe` or `.msi`, Mac `.dmg`, Linux `.deb` or `.AppImage`) and double-click it.
The app brings its own Node and opens Switchboard in its own window. Closed, it
sits in the tray. It starts at login and updates from GitHub Releases: the
page's **Update ready** button shows when there is a new version, one click.
If a git-checkout Switchboard is already running, the app just shows that one.
How it's built and released: [desktop/README.md](desktop/README.md).

## Using it

**Ctrl K** puts anything on the board in one line, typed or said: the mic
beside the box talks to type (Enter stops it so you can check the words;
Enter again sends):

```
remind fri 9am call the bank        reminder, with a desktop alert
remind in 2h check the deploy
todo send the proposal by thu
paid Acme 1500 check                money in
bill Google Workspace 14 monthly on 6
trash every tue at 7pm              a chore that comes back
note call Sam about the invoice     pick a page: a checkbox at its bottom (or a new page,
                                    or a quick note); note groceries: eggs names the page
sesh add a test for the button      pick a session: the message goes in (queued if it is busy)
shopping eggs, milk                 onto the page called Shopping (any page with a checklist)
log eggs 14                         an entry in the page "Eggs log", which shows totals
anything else                       a note
```

With `note` and `sesh` you pick where it goes from the list and stay on the
page you are on. Ctrl K also searches as you type: pages, notes, reminders and chores. Arrow
down to a result and press Enter to open it. Enter without picking one adds
the line as above.

**Notebook.** In a page, a line ending in `=` shows its answer
(`3 bags × $12.50 =` shows $37.50); `feed = 3 × 12.50` names a number to use
later, and `total =` adds up the lines above it, back to a heading. The mic
on the formatting bar talks to type at the caret (Live or Private, as in
Settings); one undo takes the words back out. `today picked up the parts` in Ctrl K
puts "6:10 PM · picked up the parts" on a page called, say, "Tue Nov 4" in the
project you are in, making it the first time. **Send to session** goes with
what you are working on, not the page: a small arrow sits at the end of the
line the caret is on, and the bar's button says what it will send ("Send this
line", "Send selection"). Either opens a picker of your open sessions with
that bullet (and the bullets under it) or the selected bullets, still bullets;
Whole page is one click there. No session running in the project's folder?
The picker offers **Start a session in** that folder (or any other folder
from a list): Start and send opens a new session there and your note goes in
as soon as the agent is ready. Each quick note has its own. It shows exactly what will go in a box
you can edit. A line above it is optional and starts empty ("Summarise these
notes into to-dos" and "Turn this into a plan" are one click). **Send** puts
it in now, or queues it until the agent is free; **Edit in the message bar**
puts it in the session's message bar instead, where nothing goes until you
press Enter.
Pages are stored as HTML and pass through one sanitiser (`public/js/sanitize.js`)
on load, paste and save, so nothing but the editor's own tags survives.

Add `@project` to file it in a project. **Projects and rules** live in
Settings. A rule is `text -> project`: when the text appears as a whole word
in a repo folder, a window title, or an email's sender, recipients or subject,
that thing goes to that project. First match wins.

**Sessions:** New session, pick an agent and a folder, and for Claude the
**Model** (Default, Sonnet, Opus, Haiku, with a 1M-context box for Sonnet and
Opus) and **Effort** (Default, Low, Medium, High, Max), remembered per folder
and passed as `claude --model` / `--effort`; Codex takes an optional model
name. Type in the terminal
as usual, or use the prompt under it: it types your message in when the agent
is free, or queues it while the agent works (Interrupt sends it right away).
Each queued message has **Send now** (stops what the agent is doing and puts
it in at once) and **Edit** (takes it out of the queue and back into the
message bar, after whatever you had typed). In Terminal view a click goes to
the agent, so Claude Code's own clickable parts work (open a running fork or
helper, Esc to come back), while a drag selects text on this screen and copies
it. **End leaves nothing behind**: every process a session started, however
deep, and even one that detached itself (an MCP server, a dev server, a
browser a script opened), carries the session's tag (`SWITCHBOARD_TERM`) and
is stopped with it; the same goes for a session that ends by itself.
Type `/` at the start of a message and a menu lists Claude Code's commands
(`/model`, `/effort`, `/clear`, `/compact`, `/context`, `/cost`, `/rename`,
`/plan`, `/resume`, `/help`, `/status`, `/diff`, `/review`,
`/security-review`) and the folder's own skills (`.claude/skills`,
`.claude/commands`, and your `~/.claude/skills`) with one line each; arrow
keys and Enter or Tab pick one, Enter again sends it. `/model` opens Claude's
picker, shown as buttons in Chat (`/effort` is a slider, so it opens in the
terminal; `/effort high` as a typed command works, and like `/model sonnet`
it saves that as your default for new sessions, which is Claude Code's own
behaviour). The session's bar reads its model, effort, context used and cost
("Opus 5.5 · high · 39% · $0.42") live from Claude Code's status line once
`npm run setup` has installed it (`bin/statusline.sh`, set only if you have no
status line of your own; the comment in `scripts/setup.mjs` shows how to chain
yours), and the model alone from the SessionStart and PostModelSwitch hooks.
Every session is one line in the right-hand panel, grouped under its repo:
named by what it is working on (Claude Code's own title for it, such as
"Login form in Checkout", read from tmux or the terminal), or by
your name for it if you gave one, and what it is doing (Working,
Your turn, Needs you, with how long it has waited), plus a second line only
when there is more to know (2 queued, build failed). The order holds still,
orange marks only what needs you, and the list follows the project picker at
the top of the page. The open session's bar carries its branch, build, linked
chats and folder, with **Stop** (interrupts what the agent is doing, like
pressing Esc; the session stays open, and the button is grey when there is
nothing to stop), **End** (asks "End this session?" in the same place, End it
or Keep, and waits for you), and More (rename, linked chats, copy the tmux
command). A session whose agent sent helpers (sub-agents) off to work stays
**Working**, with "2 helpers still working", until the last one is back; only
then is it Your turn (from Claude Code's SubagentStart and SubagentStop hooks;
`node scripts/setup.mjs hooks` adds them to an install made before). A
session leaves Needs you on Now once you have dealt with it, whether or not
you write back: Your turn goes when the session has been open on Sessions for a
few seconds, when you jump to its window, or after 3 hours; either one goes at
once with **Clear** in its panel on Now. It comes back the next time the
session finishes, asks a question or wants a permission. **Messages**, beside the paperclip,
brings in a message: the session's project's recent emails, texts and Teams
chats come first (mail either way in the last 60 days from people you have
written to or that a rule puts in a project, never newsletters), with a search,
and the other projects fold out below. Click one to add its newest message,
Earlier for the rest of the conversation, or drag it in. **Link to** a project
on a conversation from elsewhere adds a rule (Settings, Projects) with that
person's address, or the Teams chat's name, so their messages belong to that
project from then on.
Double-click a line to rename it. "Move into Switchboard" on a VS Code session
reopens it here with `claude --resume`. Claude sessions open as a chat
unless you pick Terminal (Settings, Look, **Sessions open in**, also offered
once the first time). **Chat | Terminal** on the session's bar switches one
session, remembered per session. There is always one place to type: the message bar in Chat, the
terminal itself in Terminal. When Claude asks permission or offers choices
(including "trust this folder?"), Switchboard reads the question off its
screen and shows it as buttons; a click moves to that choice and presses
Enter, only if the same question is still on screen. Writing a message
instead answers No and sends it. Sessions run without tmux (Windows, a Mac
without it) cannot have their screen read, so those questions show **Open the
terminal**. Chat reads Claude Code sessions, on this computer or on your other ones
(through the same encrypted relay as their terminals; the computer the session
runs on reads the transcript and sends back only the part being shown). Other
agents show their terminal. Copying in a session's terminal (Claude Code's
copy, or selecting with the mouse in tmux) lands on the clipboard of the
computer you are using, through the terminal's own copy code (OSC 52), not the
one the session runs on. Selecting text with the mouse is each screen's own:
a drag highlights only on the computer doing it, and letting go copies it
there (Cmd C on a Mac copies too). One session still has one screen size and
one scroll position, shared by every computer showing it. **Builds** and **Browser checks** are tabs on Sessions (old
`#actions` links still land on Builds).

### Connecting Microsoft 365 (Teams and Outlook)

Settings, Connections, **Sign in with Microsoft** uses the Switchboard app
registration (`lib/product.js`), so any work or school account can sign in.
Some companies require an admin to approve new apps first. To use your own
registration instead (about 5 minutes, shareable within a tenant):

1. entra.microsoft.com, App registrations, New registration. Name it
   Switchboard, this organizational directory only, no redirect URI.
2. Copy the Application (client) ID and the Directory (tenant) ID.
3. Authentication: "Allow public client flows" to Yes.
4. API permissions, Microsoft Graph, Delegated: Chat.Read, Mail.Read,
   ChatMessage.Send, Mail.Send, Mail.ReadWrite, offline_access. Grant admin
   consent if you can.
5. Switchboard, Settings, Microsoft 365, "Your own app registration": paste
   both IDs, Connect, and enter the code at microsoft.com/devicelogin.

### Your Switchboard account (sync)

Optional. Create it on the computer that is already set up, then sign in on
the others. Everything you set up follows you (projects, rules,
connections, signatures, notifications), and so does everything you've written down
or logged. New computers are approved from one already
signed in (a six-digit code), with the recovery key, or with the old password.
Forgot the password? Whoever owns or runs a shared project you are in presses
**Reset their password** on your card in Settings, Team, and gives you the
one-time code it shows (30 minutes). You press **Forgot password?** under Sign
in (in the app or on the web board), enter it with a new password, and you are
signed in. The old synced copy was locked with the old password, so
the service clears it (with the recovery key and sharing key) and signs out
every computer and browser; sign in on each with the new password and it uploads
what it has. You stay in every shared project, with the same access: as soon as
your new password is set, the service tells whoever gave you the code, and
their Switchboard locks each project they run to your new keys (no new invite,
no check codes to compare). Projects someone else runs ask them to compare
check codes in Team first.
The service is in `sync-worker/` (deploy with `npx wrangler deploy` after
creating the D1 database and running its schema files in order, through
`schema-v9.sql`). Optional: to email codes too (Email me a code, and a link
that opens the web board with the code filled in), give it a free
[Resend](https://resend.com) account with your domain verified there:
`npx wrangler secret put RESEND_API_KEY`, and `MAIL_FROM` (for example
`Switchboard <reset@your-domain>`) under `[vars]` in `sync-worker/wrangler.toml`.

**Your team and shared projects.** Settings, Team is people first: invite
someone once, by email, then choose which of your projects they are in (add or
take away any time), whether they are an admin (an admin invites, removes, and
changes what people can do, in the projects they are admin of; only the owner
makes admins), and for each kind of thing **None, See or Edit**:

- pages and notes, with their checklists (any page can be **Only me** and never leaves; when a project is first shared you are asked whether the pages already in it go too). A page someone else shared stays in the project for everyone: × takes it off your own card, and moving it to another project gives you a copy of your own there
- to-dos, reminders and quick notes
- repos: only the repos' names, so each person's Switchboard shows the project's builds and pull requests with their own GitHub sign-in, with **Open in Codespaces** (nothing to install), **Download ZIP**, **Open on GitHub** and, in the app, **Clone to this computer** (into one of your code folders, with gh or git and your own sign-in)
- activity: what each person is working on, a session's name and whether it is working, waiting or done, plus pushes and pull requests; never what is in a terminal, a prompt or a message
- the About card: what the project is, its people and links
- browser checks (their results), sessions, conversations, calendar, money and files (below), each off until you turn it on
- AI usage: how much of each work AI plan (Claude Team or Enterprise) the project's sessions used in the last week, and when each limit resets, shown on their Usage card beside their own plans; a personal plan is never shared, even one that ran a session in the project. Off until you turn it on

**Sessions**, shared: someone you give Sessions to sees your sessions in that
project live, as the Chat view (the transcript as the app shows it, tool calls
folded), from your computer through the relay while it is on ("Sam's computer
is offline" otherwise); never the terminal itself, keystrokes, or a session in
another project. With **Send** they can ask to send a message: it waits in the
session's queue as "Jordan asks" with Send when free, and as a Needs you card,
until you let it in; "Always let them in" lets that person's messages into that
session from then on. Their request is signed with their key and sealed to
yours; the answer is sealed to theirs. **Conversations** sorted into the
project (mail, Teams, Outlook) can be read by people you give them to; replies
stay yours (it says so beside the switch: these are other people's words).
**Calendar** events, **Money** (bills, invoices, payments), **Files** (names
and sizes) and **Browser checks** come from your computer the same way. A
**section** of a page added to a project on its own is shared as a read-only
page; the rest of that page stays yours. **Give everything** (a co-founder)
turns every kind on as far as it goes.

Share on a project's page opens the same controls for that project. Never
shared: your other projects, your sign-ins and tokens, signatures, and the raw
terminal; each person keeps their own sign-ins.

**Inviting.** Invite takes an email address. Switchboard then shows the invite
email (To, From, Subject and what it says) and sends it only when you click
Send, from your own connected mail with the name "you via Switchboard": a
branded email with one button, "Join Acme on Switchboard". Without a mail
account, Copy link. Following the link and making the Switchboard account with
that address (or signing in, if they have one) is joining: there is no second
step. If your computer is offline then, they see "You're in. Acme opens as soon
as Sam's Switchboard is online", and it finishes by itself. The link works
once, for 14 days, only for that address, and you can cancel it in Settings,
Team. Someone who sees the invitation on Now and joins there, without the
link, only asks: the sync service does not check that an account really owns
its address, so you get **Let in** beside their address in Settings, Team, and
they are in once you click it.

**Keys you can check.** Each person's keys come from the sync service, so
Switchboard keeps them the first time it sees them (on all your computers)
and never locks anything to keys that later differ: Team then says "Sam's
keys changed on the sync service", with their old and new check codes, and
nothing new goes to them until you choose. **Check codes**, at the end of
Team, shows your code and each person's: read them to each other by phone or
in person, and Mark checked. Until the web board exists, the link opens a small page on your sync
service (`/join`) with Open in Switchboard (the app on their computer; the
port can be changed, for a second copy) and the other way in: Settings,
Account, **Have an invite? Paste the link**. The invitation rides after the
`#` in the link, so it never reaches the sync service's logs.

To try the invitee's side on one computer, run a second copy
(`SWITCHBOARD_PORT=4801 SWITCHBOARD_DATA=$(mktemp -d) npm start`), open it in a
private window, make an account there with the invited address, and paste the
link (or set the join page's port to 4801 and press Open in Switchboard).

Privacy: each shared project has a key, and each kind in it a key of its own;
a person gets only the keys of the kinds they may see, locked to their own
public key, so a kind they may not see is a sealed box to them. Every page,
to-do, deletion, About card, repo list and activity line is signed by whoever
wrote it, and every Switchboard accepts it only if the signed policy says that
person may edit that kind, so a See-only person's changes are refused by
everyone else's Switchboard. The policy (who is in, with their signing key and
what each may do) is signed by the owner or an admin, and the list of admins by
the owner, whose key each Switchboard pins the first time; so the sync service
can neither add nor promote anyone, nor change what leaves your computer. An
invite for someone without an account is kept on the service as a hash of the
address and of the link's secret, and a signed list of what they may do.
Taking someone off, or someone leaving, or changing who may see a kind, gives
the project new keys; people keep the copies they already had. Projects shared
before the team (0.2.5 and 0.2.6) are moved over by the owner's Switchboard the
first time it sees them; until then the others' Switchboards wait. Everyone in
a shared project should update to this version. The code is `lib/share.js`,
`lib/routes/share.js`, `lib/emails/` and `sync-worker/src/shares.js`; the
service's tables are `schema-v5.sql` and `schema-v6.sql`.

**Team chat.** Each shared project has a chat for everyone in it, and you have
a one-to-one chat with each person you share a project with; open them from
their folders on the left of the Inbox, under Team chat. Privacy: every line is sealed on
the writer's computer and signed by them. A project chat's key is made from the
project key, so someone taken off the project reads nothing written after, and
someone who joins reads from when they joined; a one-to-one chat's key is made
by the two computers from their sharing keys, so nobody else, the sync service
included, can open it. Edits, deletions, reactions and pins are sealed lines
too, and only the writer's own edit or delete is believed. The sync service
keeps the sealed lines, who wrote each and when, and how far each person has
read (for "Seen"); "typing" is passed on and never kept. Alerts (Settings,
Notifications, "A teammate writes to you or @mentions you") come for a
one-to-one message or an @mention, never for every line in a busy chat, and the
phone push carries no words. The code is `lib/chat.js`, `lib/routes/chat.js`,
`public/js/teamchat.js` and `sync-worker/src/chat.js`; its table is
`schema-v8.sql`. Not on the web board yet.

**Your own sync service.** The account, sync, sharing and the relay all run on
one sync service, and anyone can run their own: `sync-worker/` on your own
Cloudflare account (change `database_id` in `wrangler.toml` to your own D1
database, run each `schema*.sql` in order, `npx wrangler deploy`, and add a
custom domain route if you want one). Then, on each computer before signing in,
Settings, Account, Sync service: your address. Sign-in with Google, Microsoft
or GitHub works there once you add that provider's client id and secret as
Worker secrets; email and password always works. A web board at your own
domain is designed in docs/WEB-BOARD.md.

**The web board.** Anyone with a Switchboard account can use it in a browser
at your own domain, with nothing to install: their own full Switchboard, not a
view of someone else's. Their own projects (made, renamed, coloured and grouped
in Settings, Projects), pages and notes in the same editor, to-dos, reminders
and quick notes, Ctrl K, Now, Notes, the project pages and Settings (Account,
Projects, and Team for projects they run, so they can invite people too). From
the projects shared with them it also has **Sessions** (follow and send to the
sharer's sessions, live, as the Chat view), **Builds**, **Browser checks**,
**Calendar** and **Money**, with whatever the sharer chose for each; those
come from the sharer's computer and are read there, not changed. Starting
sessions of their own, the System monitor and app-password mail need the app. It is
all kept in their own account through the same encrypted documents as the app,
opened and re-sealed in the browser, so when they install the app or sign in on
another computer it is all there. The projects they were invited to sit beside
their own, marked Shared, with what the inviter chose; their own projects and
notes are private to them unless they share one themselves. Invite emails'
button opens it, and making the account there is joining.

They can connect their own **Microsoft 365** (Teams chats and Outlook mail, in
Inbox, with replies on their click; any work, school or personal Microsoft
account, and a personal one brings its mail without Teams), **Google** (Gmail in
Inbox, with replies in the same thread on their click, and their Google
calendars on Calendar) and **GitHub** (their builds, and the pull requests
waiting on them) in Settings, Account. Google and GitHub go through the sync
service once for the exchange their sign-in needs (and Google each hour, to renew
the access), and the tokens are handed straight to the browser and sealed in the
person's own account; the service keeps none of them. Microsoft's sign-in runs from
the browser straight to Microsoft (PKCE) and Graph is called from the browser;
GitHub needs one exchange with a secret, which the sync service does and hands
the token straight back after the `#`, never keeping it. Both tokens are kept
in the person's own account, sealed. Mail by app password (iCloud, Fastmail
and others) works only in the app: a browser cannot reach a mail server.

What only exists on a computer (running sessions and terminals, local mail,
files, calendars by link, Money from mail, the System monitor) is not shown,
except what a shared project brings: a project's sessions, live from its
owner's computer, and what its owner publishes. Everything is opened in the
browser: the account key comes from the password there (scrypt), the project
keys and signatures are checked there, and edits are signed and sealed there
before they go; the service never has anything readable. The session stays in
that browser (IndexedDB, sealed with a key the browser will not export) until
Sign out, which wipes it; a private window forgets it when closed. The share
logic is one module, `public/js/shared/share-core.js`, run by the app
(`lib/share.js`) and the browser (`public/js/web/client.js`) alike.

To connect Microsoft 365 on the board, the Microsoft app registration whose
client id is the Worker variable `MS_SPA_CLIENT_ID` needs a **Single-page
application** platform with your board's address as its redirect URI (for
example `https://board.example.com/`), and the delegated permissions User.Read,
Chat.ReadWrite, ChatMessage.Send, Mail.ReadWrite, Mail.Send and offline_access;
`MS_SPA_TENANT` is `organizations` unless you set it (`common` also lets
personal Microsoft accounts in). A browser keeps a Microsoft sign-in for a day,
then asks again. To connect GitHub, a GitHub OAuth app with the callback
`https://<your board>/v1/oauth/callback/github/connect`, as the Worker secrets
`GITHUB_CONNECT_CLIENT_ID` and `GITHUB_CONNECT_CLIENT_SECRET`.

To turn it on for your own sync service: in `sync-worker/wrangler.toml`,
uncomment the `routes` line near the top with your board's name and set
`BOARD_URL` under `[vars]` to the same address, then `npx wrangler deploy`
(it hashes the page's files for their integrity checks first). With your
domain's DNS on Cloudflare, that adds the one record for that name and nothing
else. Invite links then open the board. The design and what cannot work in a
browser are in docs/WEB-BOARD.md.

**Phone push.** The phone app registers an Expo push token with the sync service
(`/v1/push/register`); a computer pings it (`/v1/push`) when a session needs you
or a GitHub build fails, after the Settings switches and quiet hours. The service
sends fixed text ("A session needs you." / "A build failed."), so it, Expo, Apple
and Google only learn that something of that kind happened. At most one ping per
kind per minute per account. Expo's push service is free. The tables are in
`schema.sql` (all `IF NOT EXISTS`); after changing `sync-worker/`, run it and
`npx wrangler deploy`.

## Where things live

| Path | What |
|---|---|
| `server.js` | Setup, security checks, the board state, background work |
| `lib/routes/*.js` | The API, one file per area: board, inbox, sessions, settings, connections, account, webhooks, notebook, routines, agent API, system |
| `lib/github.js` | GitHub Actions runs (live) and review requests |
| `lib/gmail.js`, `lib/mailservers.js` | Email over IMAP, sorting (mail, Voice, charges, receipts), provider lookup |
| `lib/microsoft.js` | Teams and Outlook through Microsoft Graph |
| `lib/conversation.js` | One open conversation (Teams, Outlook, mail, texts) for the Inbox's conversation view |
| `lib/chat.js` | Team chat: project and one-to-one chats, sealed and signed, through the sync service |
| `lib/claude.js` | Agent session states from Claude Code hooks (helpers counted) |
| `lib/projects.js`, `lib/routes/projects.js`, `public/js/project.js`, `public/js/people.js` | A project's own page: its profile (about, people, links) and its files |
| `lib/terminals.js` | Sessions Switchboard runs (tmux or a pty), the queue, linked chats |
| `lib/transcript.js`, `lib/agentmenu.js`, `lib/gitinfo.js`, `lib/routes/sessionview.js` | The chat's transcript reader (by byte offset), the agent's on-screen question read as choices, the session bar's change counts, and their API |
| `lib/feeds.js` | News and blogs: RSS and Atom, read without a parser package |
| `lib/localai.js` | Local AI models: Ollama, LM Studio, llama.cpp and Jan on localhost |
| `lib/engine.js` | Switchboard's own model engine: finds llama-server and the models, starts it sized to the card, unloads it when idle |
| `lib/routes/ai.js` | Switchboard's model: status, load, unload, settings, and the OpenAI-style door Local AI sessions use |
| `bin/localagent.mjs`, `lib/agentprompt.js`, `lib/agentrisk.js`, `lib/agentshell.js`, `lib/agentfiles.js`, `lib/agentweb.js`, `lib/agentdocs.js`, `lib/agentmemory.js`, `lib/agentusage.js` | The local agent: its screen and loop, its instructions and tools, which steps ask first, commands in a terminal, files, the web, documents, its log and memory, and its memory meter |
| `lib/lmloaded.js` | What LM Studio has loaded now and model processes other apps hold, and Unload / Unload all (Settings, Connections, Local AI models) |
| `lib/calendar.js`, `lib/caldav.js`, `lib/weather.js`, `lib/deliveries.js` | Calendars (links, and iCloud, Fastmail and Yahoo accounts over CalDAV), weather, packages |
| `lib/capture.js`, `lib/routines.js`, `lib/pages.js` | Ctrl K, chores, the notebook |
| `lib/browserchecks.js` | Browser checks: headless Playwright runs, schedules, results |
| `lib/checkauth.js`, `scripts/signin.mjs` | Signed-in checks: the visible sign-in window and the private saved sign-in |
| `lib/webhooks.js` | Webhooks in (local and through the sync service) |
| `lib/sync.js`, `lib/relay.js`, `lib/secrets.js`, `lib/share.js` | Encrypted account and sync, the live link between computers, the on-disk key; shared projects |
| `lib/desktop.js` | Windows, focus, notifications, keychain: the OS-specific parts |
| `lib/sysmon.js`, `lib/sysprobe.js` | The System monitor's numbers (processor from Node; apps, graphics, sensors and network per OS) |
| `lib/jarvis.js`, `lib/jarvistools.js`, `lib/jarvisapi.js`, `lib/jarvisactions.js` | Jarvis: quick commands, the local model, and the catalogue of every action he can run |
| `lib/mailtrack.js` | Mail tracking through your own tracker: tracked sends, opens and clicks, senders who track you |
| `lib/speedtest.js` | The network test: Cloudflare's speed test, pings, bufferbloat, the words, past results (`lib/sysprobe.js` finds the router and the link) |
| `lib/db.js` | SQLite at `~/.local/share/switchboard/switchboard.db` |
| `bin/hook.sh`, `bin/mcp.mjs`, `bin/run.mjs` | Claude hook, the MCP server, the Windows supervisor |
| `scripts/setup.mjs` | Install and uninstall on each OS |
| `scripts/publish.mjs` | Ships a release: exports the tree through a personal-data gate, bumps the version, tags, moves `stable` |
| `scripts/notices.mjs`, `THIRD-PARTY-NOTICES.txt` | The licences of everything bundled (`npm run notices` regenerates the file) |
| `eslint.config.js`, `scripts/page-globals.mjs` | `npm run lint`: an undefined name or an eval fails; the page scripts' shared names are listed by the script |
| `public/` | The page: `index.html`, `css/` (tokens, base, layout, components, pages; see docs/DESIGN.md), `fonts/`, `setup.js` (the feature registry), `js/*.js` |
| `sync-worker/` | The optional sync service (Cloudflare Worker + D1) |
| `test/` | `npm test` (node:test) |

**Related:** [switchboard-mobile](https://github.com/brettmboggs/switchboard-mobile),
the phone app (Expo), which joins your account as one more device.

## Contributing

Read [AGENTS.md](AGENTS.md) first. It is the one set of rules for people and
for every coding agent (CLAUDE.md just imports it). In short: keep personal
data out of the code, keep OS-specific calls in their three files, give every
new feature a setup-registry entry (`public/setup.js`), keep this README
current, and run `npm test`. Plans and their status are in
[docs/ROADMAP.md](docs/ROADMAP.md).
