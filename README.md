# vyo

A proactive, privacy-first iOS study & habit coach built with **React Native + Expo (SDK 58)**. Bring your own **OpenRouter**, **NVIDIA NIM**, or custom OpenAI-compatible API key — everything stays strictly on your iPhone (iOS Keychain + local SQLite, zero backend).

## Features

- **Bring Your Own AI Key (BYOK)**: Save independent keys for OpenRouter, NVIDIA NIM, or any custom OpenAI-compatible endpoint in iOS Keychain (`expo-secure-store`).
- **Live Model Picker & Guardrails**: Fetch live `/models` lists, pick from curated presets, or type any model ID. Includes **Test Connection**, daily API call & token usage tracking, optional daily call cap, and built-in fallback templates.
- **Proactive 24–72h Reminder Engine**: Generates a personalized batch of reminders respecting your **Morning Plan**, **Study Nudges**, **Evening Check-in**, and **Quiet Hours**. Schedules locally with `expo-notifications` so reminders stay timely even offline or closed.
- **Lock-Screen Quick Actions**: Long-press/hold any notification for **Start 25m**, **Snooze 15m**, **Mark Done**, or **Open Chat**.
- **Goals & Habits**: Track study goals (with optional exam countdowns & weekly minute targets) and daily habits with streaks and Done/Skip logs.
- **Focus Timer**: Built-in Pomodoro timer linked to any goal or habit; sessions auto-log minutes and extend streaks.
- **Action-Capable Coach Chat**: One continuous thread with dismissible context chips (from tapped reminders or goals). Supports tutoring Q&A plus one-tap confirmation cards (`create_goal`, `reschedule_reminder`, `start_timer`, `log_minutes`).
- **System Light / Dark Mode**: Clean Apple-inspired UI with calm indigo accents.

## Install & Run on Your iPhone

### Option 1 — Instant Testing via Expo Go (no Mac needed)
1. Install **Expo Go** from the iOS App Store.
2. Copy the `vyo` project folder onto your computer (or push it to a GitHub repo and clone it).
3. In a terminal inside `vyo/`:
   ```bash
   npm install
   npx expo start --tunnel
   ```
   *(Use `--tunnel` if your phone and computer aren't on the same Wi-Fi, otherwise `npx expo start` works too.)*
4. Scan the QR code with your iPhone **Camera** app and open it in **Expo Go**.

> **Note about Expo Go:** Local notifications, lock-screen alerts, focus timer, Keychain, SQLite, and AI chat all work in Expo Go. However, iOS limits `expo-background-task` inside Expo Go—the 24–72h batch queue keeps reminders firing between app opens.

### Option 2 — Standalone iPhone Install via EAS Build (no Mac needed)
For a real **vyo** home-screen icon, full native notification categories, and background refresh:
1. Create a free Expo account at https://expo.dev (and an Apple Developer account for installing signed ad-hoc builds onto a physical iPhone).
2. Inside `vyo/`:
   ```bash
   npm install -g eas-cli
   eas login
   eas init
   eas device:create
   eas build --platform ios --profile preview
   ```
3. When the cloud build finishes, open the EAS link/QR code on your iPhone to install **vyo** directly.

## First-Time Setup in vyo
1. Paste an **OpenRouter** (`openrouter.ai/keys`) or **NVIDIA NIM** (`build.nvidia.com`) API key and tap **Test Connection**.
2. Pick a model (OpenRouter has `:free` models ready to use).
3. Add your study subjects/habits, pick a coach persona, and set your quiet hours.
4. Allow notifications when prompted — vyo generates and schedules your first 48-hour queue immediately.
