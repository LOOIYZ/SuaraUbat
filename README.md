# 🔊 SuaraUbat — Multilingual Voice & Visual Medication Assistant for Malaysian Seniors

**Live Demo:** [https://suara-ubat.vercel.app/](https://suara-ubat.vercel.app/)  
<img width="502" height="770" alt="image" src="https://github.com/user-attachments/assets/02fcda54-ff80-450b-adaa-1d40ff397fbe" />

**Built for:** ILMUcode: Jom Bina Hackathon (YTL AI Labs)

**SuaraUbat** (*Medicine Voice*) is a zero-install, mobile-first web application designed to help Malaysian seniors and home caregivers safely understand and manage prescription medications. By snapping a photo of a clinic or pharmacy medicine bag, SuaraUbat translates complex English/Malay prescription labels into **oversized, high-contrast cards**, **slow-paced natural voice instructions** (Bahasa Melayu, Mandarin, Cantonese, and Tamil), **visual Morning / Afternoon / Night schedules**, and **one-tap dose tracking**—all while keeping pills safely inside their original blister packaging.

---

## 🚨 Problem Statement

**Malaysia becomes an ageing nation by 2030 (15.3% aged 60+)**, yet home medication management relies on tiny, clinical labels—leaving seniors and caregivers vulnerable to three critical hazards (reported by *KKM*, *CodeBlue*, and *The Star*):

- **📦 Blister-Pack Stripping:** Popping pills into traditional pillboxes exposes medicine to humidity (degrading efficacy) and causes look-alike mix-ups.
- **🔤 Unreadable Clinical Labels:** Tiny English/Malay text with abbreviations (`OD`, `BD`, `TDS`, `PC`) leads to misread dosages and unsafe herb-drug mixing.
- **💊 Polypharmacy & Double-Dosing:** Managing multiple chronic meds without tracking causes missed doses or accidental double-dosing (liver/kidney toxicity).
---

## 💡 Why SuaraUbat Works (Comparison with Alternatives)

Most existing solutions either force seniors to break KKM packaging guidelines or assume high digital and English literacy. SuaraUbat bridges the gap by combining zero-friction mobile web access with Malaysian language and safety design:

| Feature / Safety Criteria | **SuaraUbat** | **Traditional Pillbox (*Bekas Pil*)** | **Generic Med Apps (e.g., Medisafe)** | **General AI / Translate Apps** |
| :--- | :--- | :--- | :--- | :--- |
| **Keeps Pills in Original Foil (KKM Safe)** | ✅ Yes — seniors scan the bag and keep pills sealed in blister packs | ❌ No — requires popping pills out, risking moisture damage & mix-ups | ⚠️ Partial — still requires manual reading/typing of drug names | ⚠️ Partial — no scheduling or dose tracking |
| **Zero-Install & Senior Accessibility** | ✅ Opens via link, 22px+ high-contrast UI, no complex menus | ✅ Physical object, no phone needed | ❌ Requires app store download, account signup & manual data entry | ❌ Small text, chat-based UX is confusing for seniors |
| **Malaysian Multilingual Voice (TTS)** | ✅ Natural full-sentence speech at 0.85x speed in **BM, Mandarin, Cantonese & Tamil** (fixes `/` & abbreviation reading) | ❌ No audio guidance | ❌ Mostly English-only; robotic or absent dialect support | ⚠️ General LLMs often drift into Indonesian (~66% of Malay prompts) and read symbols literally |
| **Daily Schedule & Double-Dose Protection** | ✅ Auto-grouped **Pagi / Tengah Hari / Malam** slots, alarms, auto-voice reminders & one-tap **"Sudah Makan / Taken"** log | ❌ No alarms; easy to forget or open the wrong compartment | ✅ Has reminders, but high setup friction leads to abandonment | ❌ Stateless; cannot track doses or trigger alarms |
| **Human-in-the-Loop Safety** | ✅ Highlights blurry/uncertain fields in yellow for confirmation | ❌ No error checking | ❌ Relies entirely on accurate manual entry | ❌ Prone to silent OCR hallucinations |
| **Malaysian Data Residency** | ✅ Powered by **ILMU Vision API** hosted on Malaysian sovereign infrastructure | N/A | ❌ Offshore cloud servers | ❌ Offshore cloud servers |

---

## 🔄 End-to-End User Workflow

## 🔄 End-to-End User Workflow

**Photo in → Multilingual voice & daily safety schedule out** in 5 zero-friction steps:

1. **📷 Snap Bag** — Capture a clinic/pharmacy label; **ILMU Vision API** extracts drug name, pill count, timing, and warnings.
2. **🔍 Verify & Translate** — Review on a **22px+ high-contrast card** in **BM, 华语, 粤语, or தமிழ்** (blurry fields highlight in yellow for confirmation).
3. **🔊 Listen (0.85x)** — Tap **Play Voice** to hear natural full-sentence speech (converting `1/2` or `TDS` into clear spoken words).
4. **☀️ Auto-Schedule** — Meds sort into **Pagi / Tengah Hari / Malam** slots showing exact pill counts and meal rules.
5. **⏰ Dose Lock** — Alarms and auto-voice trigger on time; tapping **"Sudah Makan / Taken"** logs the dose and blocks double-dosing.

---

## 🧑‍⚖️ Judge's Quick-Start Guide (Test in 60 Seconds)

No installation, account registration, or physical clinic medicine bag is required to evaluate **SuaraUbat**:

1. **Open the Live Web App:** Visit **[https://suara-ubat.vercel.app/](https://suara-ubat.vercel.app/)** on your phone (recommended) or desktop browser. *(Tip: Ensure your device volume is turned up and not on silent mode for voice playback.)*
2. **Scan or Upload a Sample Label:**
   * Tap the main **Scan / Upload Medicine Bag** button.
   * Take a photo of any medicine packet/label on your desk, or upload a sample image of a Malaysian *Klinik Kesihatan* / pharmacy label (you can also snap a photo of a label displayed on another screen).
3. **Test Multilingual Voice Playback:**
   * Review the extracted medicine name, pill count, and meal timing on the oversized high-contrast card.
   * Switch between **Bahasa Melayu**, **华语 (Mandarin)**, **粤语 (Cantonese)**, and **தமிழ் (Tamil)** tabs and tap **Play Voice / Dengar Suara** to hear natural, slow-paced (`0.85x`) spoken instructions.
4. **Verify Schedule & Double-Dose Lock:**
   * Save the medication to see it automatically organized into **Morning (*Pagi*)**, **Afternoon (*Tengah Hari*)**, or **Night (*Malam*)** slots.
   * Tap **Sudah Makan / Taken** to log a completed dose and see how the card locks to prevent accidental double-dosing.

---

## 🛠️ Tech Stack

* **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS (Mobile-Portrait PWA layout)
* **AI Vision & Translation:** ILMU Vision API (`ilmu-vision-v1.3` via OpenAI-compatible endpoint, hosted in Malaysia)
* **Voice Synthesis (TTS):** Web Speech API (`window.speechSynthesis`) tuned for `ms-MY`, `zh-CN`, `zh-HK`, and `ta-IN` with slow playback speed and spoken-text sanitization
* **Deployment:** Vercel (HTTPS for mobile camera & speech APIs)
