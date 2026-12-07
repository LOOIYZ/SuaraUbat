<h1 align="center">🔊 SuaraUbat</h1>

<p align="center">
  <b>Multilingual Voice & Visual Medication Assistant for Malaysian Seniors</b><br/>
  <i>Built for ILMUcode: Jom Bina Hackathon (YTL AI Labs)</i>
</p>

<p align="center">
  <a href="https://suara-ubat.vercel.app/"><img src="https://img.shields.io/badge/🚀_Live_Demo-suara--ubat.vercel.app-2563EB?style=for-the-badge" alt="Live Demo" /></a>
  <img src="https://img.shields.io/badge/AI-ILMU_Vision_API-10B981?style=for-the-badge" alt="ILMU Vision API" />
  <img src="https://img.shields.io/badge/PWA-Installable_Offline-7C3AED?style=for-the-badge" alt="PWA" />
  <img src="https://img.shields.io/badge/Languages-BM_|_华语_|_粤语_|_தமிழ்-F59E0B?style=for-the-badge" alt="Languages" />
</p>

<p align="center">
  <img src="https://github.com/user-attachments/assets/616433e1-439b-456f-b38f-60d61d2eccc2" alt="SuaraUbat Homepage" width="260" height="540" />
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="https://github.com/user-attachments/assets/e0febfb6-8942-4d00-9e15-07089e36f1b3" alt="SuaraUbat Today Schedule" width="260" height="540" />
</p>

**SuaraUbat** (*Medicine Voice*) is a zero-install, mobile-first Progressive Web App (PWA) designed to help Malaysian seniors and home caregivers safely understand and manage prescription medications. Open it instantly via link—or tap **Install** to save it directly to your phone's home screen with offline `localStorage` persistence. By snapping a photo of a clinic or pharmacy medicine bag, SuaraUbat translates complex English/Malay prescription labels into **oversized, high-contrast cards**, **slow-paced natural voice instructions** (Bahasa Melayu, Mandarin, Cantonese, and Tamil), **visual Morning / Afternoon / Night schedules**, and **one-tap dose tracking**—all while keeping pills safely inside their original blister packaging.

---

## 🚨 Problem Statement

**Malaysia becomes an ageing nation by 2030 (15.3% aged 60+)**, yet home medication management relies on tiny, clinical labels—leaving seniors and caregivers vulnerable to three critical hazards (reported by *KKM*, *CodeBlue*, and *The Star*):

- **📦 Blister-Pack Stripping:** Popping pills into traditional pillboxes exposes medicine to humidity (degrading efficacy) and causes look-alike mix-ups.
- **🔤 Unreadable Clinical Labels:** Tiny English/Malay text with abbreviations (`OD`, `BD`, `TDS`, `PC`) leads to misread dosages and unsafe herb-drug mixing.
- **💊 Polypharmacy & Double-Dosing:** Managing multiple chronic meds without tracking causes missed doses or accidental double-dosing (liver/kidney toxicity).

---

## 💡 Why SuaraUbat Works (Comparison with Alternatives)

Most existing solutions either force seniors to break KKM packaging guidelines or assume high digital and English literacy. SuaraUbat bridges the gap by combining instant web + installable PWA access with Malaysian language and safety design:

| Feature / Safety Criteria | SuaraUbat | Traditional Pillbox (Bekas Pil) | Generic Med Apps (e.g., Medisafe) | General AI / Translate Apps |
| :--- | :--- | :--- | :--- | :--- |
| **Keeps Pills in Original Foil (KKM Safe)** | ✅ Yes — seniors scan the bag and keep pills sealed in blister packs | ❌ No — requires popping pills out, risking moisture damage & mix-ups | ⚠️ Partial — still requires manual reading/typing of drug names | ⚠️ Partial — no scheduling or dose tracking |
| **Zero-Install or 1-Tap PWA Install** | ✅ Works instantly via link *or* installs to home screen (`localStorage` offline persistence, 22px+ high-contrast UI) | ✅ Physical object, no phone needed | ❌ Heavy app store download, account signup & manual data entry | ❌ Small text, chat-based UX is confusing for seniors |
| **Malaysian Multilingual Voice (TTS)** | ✅ Natural full-sentence speech at 0.85x speed in **BM, Mandarin, Cantonese & Tamil** (fixes `/` & abbreviation reading) | ❌ No audio guidance | ❌ Mostly English-only; robotic or absent dialect support | ⚠️ General LLMs often drift into Indonesian (~66% of Malay prompts) and read symbols literally |
| **Daily Schedule & Double-Dose Protection** | ✅ Auto-grouped **Pagi / Tengah Hari / Malam** slots, alarms, auto-voice reminders & one-tap **"Sudah Makan / Taken"** log | ❌ No alarms; easy to forget or open the wrong compartment | ✅ Has reminders, but high setup friction leads to abandonment | ❌ Stateless; cannot track doses or trigger alarms |
| **Human-in-the-Loop Safety** | ✅ Highlights blurry/uncertain fields in yellow for confirmation | ❌ No error checking | ❌ Relies entirely on accurate manual entry | ❌ Prone to silent OCR hallucinations |
| **Malaysian Data Residency** | ✅ Powered by **ILMU Vision API** hosted on Malaysian sovereign infrastructure | N/A | ❌ Offshore cloud servers | ❌ Offshore cloud servers |

---

## 🔄 End-to-End User Workflow

**Photo in → Multilingual voice & daily safety schedule out** in 5 zero-friction steps (with optional **1-tap PWA Install** to save schedules and logs in device `localStorage`):

```mermaid
flowchart LR
    A[📷 Clinic Bag Photo] --> B[🇲🇾 ILMU Vision API<br/>ilmu-vision-v1.3]
    B --> C{🔍 Confidence Check}
    C -->|Blurry| D[🟡 Yellow Highlight<br/>User Confirms]
    C -->|Clear| E[🗣️ Web Speech TTS<br/>0.85x BM / ZH / YUE / TA]
    D --> E
    E --> F[📅 PWA localStorage<br/>Pagi · Tengah Hari · Malam]
    F --> G[🔒 One-Tap Dose Lock<br/>Prevents Double-Dosing]
```

1. **📷 Snap Bag** — Capture a clinic/pharmacy label; **ILMU Vision API** extracts drug name, pill count, timing, and warnings.
2. **🔍 Verify & Translate** — Review on a **22px+ high-contrast card** in **BM, 华语, 粤语, or தமிழ்** (blurry fields highlight in yellow for confirmation).
3. **🔊 Listen (0.85x)** — Tap **Play Voice** to hear natural full-sentence speech (converting `1/2` or `TDS` into clear spoken words).
4. **☀️ Auto-Schedule** — Meds sort into **Pagi / Tengah Hari / Malam** slots showing exact pill counts and meal rules.
5. **⏰ Dose Lock & Local Save** — Alarms and auto-voice trigger on time; tapping **"Sudah Makan / Taken"** logs the dose locally and blocks double-dosing.

---

## 🧑‍⚖️ Judge's Quick-Start Guide (Test in 60 Seconds)

> [!TIP]
> **No medicine bag nearby?** Open [suara-ubat.vercel.app](https://suara-ubat.vercel.app/) and tap **Try scan** on the built-in Malaysian clinic sample bag to test the full AI extraction + multilingual voice flow in under 30 seconds.

No app store download, account registration, or physical clinic medicine bag is required to evaluate **SuaraUbat**:

1. **Open (or Install) the PWA:** Visit [https://suara-ubat.vercel.app/](https://suara-ubat.vercel.app/) on your phone (recommended) or desktop browser—or tap **Install** in the top bar to save it to your home screen with persistent local storage. *(Tip: Ensure device volume is turned up and not on silent mode for voice playback.)*
2. **Scan or Upload a Sample Label:**
   - Tap **Scan Medicine** (or tap **Try scan** on the built-in Malaysian clinic sample bag if you don't have a medicine bag nearby).
   - Take a photo of any medicine packet/label on your desk, or upload a sample image of a Malaysian *Klinik Kesihatan* / pharmacy label.
3. **Test Multilingual Voice Playback:**
   - Review the extracted medicine name, pill count, and meal timing on the oversized high-contrast card.
   - Switch between **Bahasa Melayu**, **华语 (Mandarin)**, **粤语 (Cantonese)**, and **தமிழ் (Tamil)** tabs and tap **Play Voice / Dengar Suara** to hear natural, slow-paced (`0.85x`) spoken instructions.
4. **Verify Schedule & Double-Dose Lock:**
   - Save the medication to see it automatically organized into **Morning (Pagi)**, **Afternoon (Tengah Hari)**, or **Night (Malam)** slots in **My Meds** (saved locally on your device).
   - Tap **Sudah Makan / Taken** to log a completed dose and see how the card locks to prevent accidental double-dosing.

---

## 🛠️ Tech Stack

- **Frontend & Storage:** Next.js (App Router), TypeScript, Tailwind CSS (Installable Mobile-Portrait PWA with client-side `localStorage` persistence)
- **AI Vision & Translation:** ILMU Vision API (`ilmu-vision-v1.3` via OpenAI-compatible endpoint, hosted in Malaysia)
- **Voice Synthesis (TTS):** Web Speech API (`window.speechSynthesis`) tuned for `ms-MY`, `zh-CN`, `zh-HK`, and `ta-IN` with slow playback speed (`0.85x`) and spoken-text sanitization
- **Deployment:** Vercel (HTTPS for mobile camera, PWA install prompt, and speech APIs)

<details>
<summary><b>⚙️ Run Locally (For Developers & Technical Judges)</b></summary>

1. Clone the repository:
   ```bash
   git clone [https://github.com/LOOIYZ/SuaraUbat.git](https://github.com/LOOIYZ/SuaraUbat.git)
   cd SuaraUbat
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Copy `.env.example` to `.env.local` and configure your ILMU Vision API credentials.
4. Start the development server:
   ```bash
   npm run dev
   ```

</details>
