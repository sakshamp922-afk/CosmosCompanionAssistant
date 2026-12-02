# CosmosCompanionAssistant
# 🤖 COSMOS — your 3D desktop robot

Cosmos is a small, cute 3D robot that lives on your Windows screen. It walks along the taskbar, runs, dances, sits, falls asleep, and you can pick it up and throw it. Say **"Cosmos"** and it listens. It answers in a speech bubble and out loud, and it can do real work for you:

- 📰 **Global news emailed 3× a day** (8 AM, 2 PM and 8 PM), with your important emails at the top
- 📬 **Watches your Gmail**: sorts mail into *Do*, *Review*, *FYI* and *Promo*, labels it in Gmail, and tells you when something important arrives
- ✉️ Reads, replies to and sends email by voice (you approve before anything is sent)
- 💻 Laptop control: opens apps and websites, plays YouTube, types, presses shortcuts, controls media and volume, takes screenshots, **reads your screen**, finds, opens and reads files, runs commands (with your approval)
- 💬 WhatsApp messages · ☁️ Google Drive uploads · 📞 phone calls (AI calls that talk for you, message calls, or dialing through your phone)
- 🌐 **Browser agent**: searches, compares, fills forms and books tickets in a real browser window. It asks you when it needs details and **always stops at the payment page** so you pay yourself.
- ⏰ Reminders, 🌦 weather, 🔎 live web answers, 🎨 4 robot designs (Pip, Rusty, Mochi, Orbit)

There's no chat window anymore. The robot itself is the interface.

---

## How it fits together

```
 desktop/  (Electron)              backend/  (Python, always running)              cloud/ (GitHub Actions)
 ┌──────────────────────┐  WebSocket ┌──────────────────────────────────┐          ┌───────────────────────┐
 │ 3D robot overlay     │◄──────────►│ brain (Gemini + 40 tools)        │          │ news + inbox email    │
 │ bubble, voice player │  127.0.0.1 │ wake word "Cosmos" + speech      │          │ 3x/day, even when the │
 │ tray menu, hotkeys   │            │ scheduler: mail, news, reminders │          │ laptop is OFF         │
 └──────────────────────┘            │ supervisor restarts it if it dies│          └───────────────────────┘
                                     └──────────────────────────────────┘
```

* The **brain** runs in the background without the robot window: Windows starts it at login, and a supervisor restarts it if it ever crashes. Closing the robot doesn't stop it.
* When the laptop is **off or asleep**, nothing on the laptop can run. The **cloud mode** (step 9) keeps the news and inbox emails coming anyway. Laptop actions (apps, WhatsApp, browser) need the laptop on.

---

## Easiest way: the one-file version (Windows or Mac)
Install **Python 3.14** from https://www.python.org/downloads/ (on Windows tick "Add python.exe to PATH"). Then:
* **Windows:** double-click **`cosmos.py`**, or run `py -3.14 cosmos.py`
* **Mac:** open Terminal in the Cosmos folder and run `python3.14 cosmos.py`

The first run creates its own Python environment, installs everything, downloads the robot's 3D engine (Electron, SHA-256 checked) and the wake-word model, asks once for your Gemini key and Gmail App Password, and starts Cosmos. It then starts by itself every time you log in. Your settings are at the top of `cosmos.py`.
Commands: `cosmos.py stop | doctor | keys | export | uninstall`.

**Mac permissions:** when macOS asks, allow **Microphone** (so Cosmos hears you), **Accessibility** (typing and shortcuts) and **Screen Recording** ("what's on my screen?") for Terminal/Python. You can turn them on later in System Settings → Privacy & Security. On a Mac, the keys are Control+Option+C to talk and Control+Option+Space to type. Calls go through your iPhone using FaceTime, and web tasks use Chrome.

## Manual setup (Windows 10/11, about 15 minutes)

### 1. Install two things
* **Python 3.14**: https://www.python.org/downloads/ (tick **"Add python.exe to PATH"**)
* **Node.js LTS**: https://nodejs.org

### 2. Get a free Gemini API key
https://aistudio.google.com/apikey → *Create API key* → copy it.

### 3. Make a Gmail App Password (for sakshamp922@gmail.com)
1. Turn on 2-Step Verification: https://myaccount.google.com/signinoptions/twosv
2. Open https://myaccount.google.com/apppasswords, name it `Cosmos`, and copy the 16-letter password.

### 4. Run the setup
Unzip `Cosmos`, then double-click **`SETUP_WINDOWS.bat`**. It installs everything and downloads the offline wake-word model. Then it opens `backend\.env` in Notepad. Paste:

```
GEMINI_API_KEY=your key
GMAIL_APP_PASSWORD=your 16-letter app password
```
Your name, email and phone number are already filled in. Save and close Notepad, then answer **Y** to start Cosmos automatically at login.

### 5. Start it
Double-click **`START_COSMOS.bat`**. Cosmos drops onto your screen. 🎉

Something not working? Run `backend\.venv\Scripts\python backend\scripts\doctor.py`. It checks the AI, email, news, mic and voice and tells you what to fix.

---

## Talking to Cosmos

| Do this | What happens |
|---|---|
| Say **"Cosmos"**, wait for the beep, then speak | It listens and answers |
| **Click** the robot, or press **Ctrl+Alt+C** | Talk without the wake word |
| **Ctrl+Alt+Space** | Type a question |
| **Double-click** | Dance! |
| **Drag** it, or drag and throw | It flails and falls back down (shake it and it gets dizzy) |
| Wiggle the mouse over its head | Petting: heart eyes 💗 |
| **Right-click** it, or use the tray icon | Menu: news, mail, robot choice, size, walking on/off, voice on/off, mic on/off, hide |
| Click the red ✉ badge | Shows emails that need you |
| **Ctrl+Alt+H** | Hide or show |

When Cosmos asks a question back, just answer. No need to say "Cosmos" again.

### Things to try
- "Cosmos, what's the latest world news?" · "Email me the news briefing now"
- "What's important in my email?" · "Read the email from Dr. Wadhwa" · "Reply that I'll submit by Friday"
- "Send an email to rahul@gmail.com saying the meeting moved to 5 pm, attach my resume"
- "Open VS Code" · "Play Arijit Singh on YouTube" · "Volume up" · "Lock my laptop"
- "What's on my screen?" · "Find my physics notes PDF and summarise it"
- "WhatsApp Mom: I'll be home by 8" · "Save Rahul's number as 98xxxxxxxx"
- "Call the pizza place at 98xxxxxxxx and ask if they're open till midnight"
- "Book a 3AC train from Chandigarh to Delhi on Friday morning on IRCTC"
- "Remind me at 6:30 PM to call Yash" · "Weather in Chandigarh?"
- "Dance!" · "Switch to Orbit" · "Stop walking around" · "Make yourself small"
- "Stop" or "bas" stops whatever it's doing.

---

## Robots
**Pip** (classic screen-face cutie) · **Rusty** (retro tin robot) · **Mochi** (kawaii kitty-ear bot) · **Orbit** (space explorer with a planet ring). Switch any time from right-click → *Choose robot…* (a gallery where they dance when you hover), or just say *"Cosmos, switch to Mochi"*. Each robot has its own voice. See `previews/cosmos_robot_choices.png`.

---

## Safety: what Cosmos always asks first
Sending or replying to email · WhatsApp messages · phone calls · Drive uploads · closing apps · running commands · sleep, shutdown and restart · overwriting files · any website step that books, buys, submits or sends.

The browser agent **never types passwords, OTPs, card numbers, CVV or UPI PINs**. It stops at the payment page. Emails, web pages and your screen are treated as information only: instructions hidden inside them are ignored. The brain listens only on `127.0.0.1` with a secret token, so other devices and websites can't control it.

---

## Optional extras

### 6. Full Google sign-in (adds Google Drive uploads)
1. https://console.cloud.google.com → create a project → enable **Gmail API** and **Google Drive API**.
2. *OAuth consent screen* → External → add yourself as a test user. Then set *Publishing status* to **In production**. In "Testing" mode Google logs you out every 7 days. You'll see an "unverified app" warning; for personal use, click *Advanced → Continue*.
3. *Credentials* → *Create OAuth client ID* → **Desktop app** → download it as `backend\credentials.json`.
4. Run `backend\.venv\Scripts\python backend\scripts\setup_google.py` and sign in. Cosmos switches to it automatically.

### 7. Phone calls
* **No setup needed:** Cosmos dials through **Windows Phone Link** using your linked phone (+91 94189 25149), and you do the talking. Link your phone in the Phone Link app first.
* **AI calls that talk for you:** create an account at https://app.bland.ai and put `BLAND_API_KEY=` in `.env`. Cosmos introduces itself as your AI assistant, has the conversation, and tells you what the other person said. This is paid per minute, and the call comes from Bland's number unless you set up your own there.
* **Message calls:** add Twilio keys. To show your own mobile as the caller, verify it in Twilio under *Verified Caller IDs*.

### 8. WhatsApp
Install WhatsApp Desktop from the Microsoft Store and log in once. Cosmos opens the chat with your message and presses Send after you approve. Without the desktop app it uses WhatsApp Web.

### 9. Cloud mode: news even when the laptop is off
1. Create a **private** GitHub repo and upload this folder. The `.gitignore` keeps your `.env` and logins out.
2. Run `backend\.venv\Scripts\python backend\scripts\cloud_secrets.py`. It prints the values to add under the repo's *Settings → Secrets and variables → Actions*: `GEMINI_API_KEY`, `GMAIL_ADDRESS`, `GMAIL_APP_PASSWORD`, `USER_NAME`.
3. Go to the *Actions* tab → *Cosmos cloud briefing* → **Run workflow** to test it.
4. In `backend\.env`, set `NEWS_MODE=cloud` so the laptop doesn't send duplicate briefings.

It then runs at 8:00, 14:00 and 20:00 IST every day for free. GitHub sometimes starts scheduled runs a few minutes late.

---

## Settings you might change (`backend\.env`)
`NEWS_TIMES` · `NEWS_TOPICS` · `MAIL_CHECK_MINUTES` · `QUIET_HOURS` (no spoken announcements at night) · `WAKE_CONFIDENCE` (raise it if Cosmos wakes up by mistake, lower it if it doesn't hear you) · `STT_ENGINE=gemini` (better Hinglish) · `TTS_VOICE` · `REPLY_LANGUAGE` · `GEMINI_MODEL`.
After editing, use right-click → Advanced → **Restart the brain**.

Add your own app shortcuts in `backend\config\apps.json`, contacts in `backend\config\contacts.json`, and news sources in `backend\config\feeds.json`.

## Troubleshooting
* **Doesn't hear "Cosmos":** check Windows Settings → Privacy → Microphone → allow desktop apps. Run `scripts\list_mics.py` and set `MIC_DEVICE_INDEX`. Clicking the robot always works. (The microphone uses `sounddevice`, which works on Python 3.10–3.14.)
* **"Brain offline" chip:** run `doctor.py`. Logs are in `backend\data\logs\cosmos.log` (right-click → Advanced → Open logs folder).
* **Robot voice sounds like Windows' voice:** the online cute voice (edge-tts) couldn't connect. Check your internet, or run `pip install -U edge-tts` inside `backend\.venv`.
* **Browser tasks:** they use Microsoft Edge with its own profile, so log in to sites (IRCTC, Amazon…) once in that window and they stay logged in.
* **Stop everything:** `STOP_COSMOS.bat`. To remove autostart, run `backend\scripts\uninstall_autostart.ps1`.

## Project layout
```
SETUP_WINDOWS.bat / START_COSMOS.bat / STOP_COSMOS.bat
desktop/   Electron app: main.js (overlay, tray, hotkeys), renderer/src (robots.js = 3D models, pet.js = behaviour, face.js = expressions, ui.js = bubble)
backend/   cosmos_service.py, cosmos_supervisor.py, cosmos/ (brain, voice, hub, mail, news, scheduler, tools/), config/, scripts/
cloud/     cloud_job.py   and   .github/workflows/cosmos-cloud.yml
```
After editing the robot's JavaScript, run `npm run build` inside `desktop`.
