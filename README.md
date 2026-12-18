# Point: point at anything, get its app

**Show your phone any physical thing and get the app it should have come with.** A washing machine you can't read, a confusing parking sign, a medicine strip, a dashboard warning light, a fire extinguisher: in a few seconds Point streams a working interface for *that exact object*, with buttons that work, steps that match what's in front of you, and answers that update as you tap. All of it is in your language.

**The app is drawn on the object itself.** Numbered markers sit on the real buttons and labels in your photo; tap one to see what it does. And the app **does things**: it starts the wash timer, sets your dose reminders (with a calendar file for phone alarms) and calls the number printed on the pack, pre-filled and one tap away.

**It remembers.** Every object you point at stays in *My things*, with what you chose, its running timer and its next reminder. Then **print a QR sticker and put it on the object.** Everyone who scans it shares **one live app**: when Mum starts the washing machine timer on her phone, Dad's phone shows "Blue phone started Washing Machine Cycle · 32:10 left". **Ask it anything**, by voice or typing, in your language, and it answers with a new screen, not a paragraph.

**Live:** https://point-at-anything.web.app

Built for the OpenUI **Burn the Chat** buildathon (Application track).

## Why it isn't a chat
Ask a chatbot about a washing machine and you get a wall of text. Point answers with the machine's **interface**:

| Point at… | The app you get |
|---|---|
| Parking signs | "Can I park here?" Pick a day, time and vehicle; the verdict updates **live**, with no model call |
| A Japanese washing machine | Every button marked and translated on the photo; a load calculator; **"Start 35 min wash timer"**, shared with the whole house |
| A medicine strip or box (Indian or Russian) | Markers on the brand, composition and expiry; **"Remind me at 8 AM, 2 PM and 8 PM for 3 days"**; Schedule H warning |
| A dashboard warning light | What it means, how urgent it is, and what to do next |
| A fire extinguisher | An emergency use guide you can follow under stress |

## How it works
1. **Photo in.** The image goes to Gemini (`gemini-3.5-flash-lite` through Firebase AI Logic, protected by App Check).
2. **OpenUI Lang out.** The system prompt is generated from OpenUI's component library (`openuiLibrary.prompt()`), plus Point's design rules: identify the object, read every label, and build the 2–4 jobs a person needs, grounded in what is printed on it.
3. **Streaming render.** `@openuidev/react-lang`'s `Renderer` draws the app while it streams in.
4. **Live logic.** Decision tools bind inputs to `$variables` and compute the verdict with ternary expressions, so "Can I park now?" updates instantly as you choose.
5. **Actions.** Buttons use `@ToAssistant(...)`. Point sends the tap, the form state and the conversation back to Gemini, and the app re-renders focused on that request, with a local Back.
6. **A custom OpenUI library.** `openuiLibrary.extend()` adds `ObjectPhoto` + `Marker` (boxes on the user's own photo, 0–1000 coordinates from Gemini's vision) and three real actions, `@Remind`, `@Timer` and `@Call`, which the host executes (.ics calendar file and notifications, a persistent countdown, `tel:`).
7. **Memory.** The Renderer's `initialState`/`onStateUpdate` keep every choice; things live in local storage with their timers and reminders.
8. **Shared live state.** A stickered object syncs its `$variables` and an activity log through Firestore (`pointLive/{id}`), so every phone that scans it sees the same app.
9. **Under the hood.** Tap `</> OpenUI Lang` to watch the program Gemini is writing, streamed beside the app.
10. **Stickers.** Save stores the program, its language and a small photo in Firestore under a short id (`/a/<id>`), and renders a printable QR sticker.

## Run it locally
```bash
npm install
# .env.local: VITE_FIREBASE_* web config + VITE_RECAPTCHA_ENTERPRISE_KEY
# .env.development.local: VITE_APPCHECK_DEBUG_TOKEN (localhost only)
npm run dev
```
Firebase: enable AI Logic (Gemini Developer API), App Check (reCAPTCHA Enterprise), Anonymous Auth, and Firestore with the rules in `firestore.rules`.

## Notes
- **Answers can be wrong.** Point adds safety callouts for medicines, electricity, gas, chemicals and vehicles, and says when to call a professional.
- **Privacy:** photos are sent to Gemini to build the app. Only when you save a sticker is a small 480-px copy stored, so the shared app can keep answering.
- **Sample photos** are from Wikimedia Commons; see [public/samples/CREDITS.md](public/samples/CREDITS.md).

## License
Apache 2.0
