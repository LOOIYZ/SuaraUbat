# 🔊 SuaraUbat — Multilingual Voice & Visual Medication Assistant for Malaysian Seniors

**Live Demo:** [https://suara-ubat.vercel.app/](https://suara-ubat.vercel.app/)  
<img width="502" height="770" alt="image" src="https://github.com/user-attachments/assets/02fcda54-ff80-450b-adaa-1d40ff397fbe" />

**Built for:** ILMUcode: Jom Bina Hackathon (YTL AI Labs)

**SuaraUbat** (*Medicine Voice*) is a zero-install, mobile-first web application designed to help Malaysian seniors and home caregivers safely understand and manage prescription medications. By snapping a photo of a clinic or pharmacy medicine bag, SuaraUbat translates complex English/Malay prescription labels into **oversized, high-contrast cards**, **slow-paced natural voice instructions** (Bahasa Melayu, Mandarin, Cantonese, and Tamil), **visual Morning / Afternoon / Night schedules**, and **one-tap dose tracking**—all while keeping pills safely inside their original blister packaging.

---

## 🚨 Problem Statement

Malaysia is projected to become an ageing nation by 2030, with **15.3% of the population (5.8 million people) aged 60 and above** (Perak already leads the nation at 14.9%), and chronic diseases accounting for roughly **73% of deaths**. Based on reports from Malaysia's Ministry of Health (**KKM**), *CodeBlue*, *The Star*, and *mStar*, elderly Malaysians face three interconnected medication hazards at home:

1. **Hazards of Pre-Sorting & Removing Original Packaging**  
   Many seniors and caregivers strip pills out of their original aluminum blister packs into traditional weekly pillboxes for convenience. Malaysian pharmacists and KKM officials warn that removing original foil exposes medication to humidity and light—degrading drug efficacy—and creates a high risk of confusing **look-alike medicines**.
2. **Language Barriers, Unreadable Labels & Communication Gaps**  
   *Klinik Kesihatan* and pharmacy labels are typically printed in small English or Bahasa Melayu text packed with clinical abbreviations (`OD`, `BD`, `TDS`, `PRN`, `PC`). Seniors who do not read English/Malay fluently, experience declining vision or hearing, or rely on untrained home caregivers frequently misread dosages, delay treatment, or unsafely combine prescription drugs with traditional herbs.
3. **Forgetfulness, Polypharmacy & Accidental Double-Dosing**  
   Elderly patients managing multiple chronic medications (*polifarmasi*) are at high risk of mixing up schedules (leading to emergencies such as hypoglycemic coma) or forgetting they just took a dose and **accidentally double-dosing**, which can cause severe liver or kidney toxicity.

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

SuaraUbat compresses medication management into **5 simple, senior-friendly steps**:

1. **📷 Scan Medicine Bag**  
   The senior or caregiver taps one large camera button to snap a photo of a clinic/pharmacy medicine bag. The image is compressed client-side and sent to the **ILMU Vision API** to extract the medicine name, pill count, timing, meal rules, and warnings.
2. **🔍 Verify & Translate**  
   Instructions appear on a clutter-free, oversized-font card (`22px+`) with instant tabs for **Bahasa Melayu, 华语 (Mandarin), 粤语 (Cantonese), and தமிழ் (Tamil)**. Any blurry or uncertain text is highlighted in yellow for manual confirmation.
3. **🔊 Voice Playback**  
   Tapping the prominent **"Play Voice / Dengar Suara"** button reads natural, full-sentence instructions aloud at a slower, senior-friendly pace (`0.85x`)—converting fractions and abbreviations (like `1/2` or `TDS`) into clear spoken words instead of robotic symbols.
4. **☀️ Arrange Daily Schedule**  
   Saved medicines are automatically organized into **Morning (*Pagi*)**, **Afternoon (*Tengah Hari*)**, and **Night (*Malam*)** visual slots, clearly showing the exact pill count (*"take how many"*) and before/after meal rules.
5. **⏰ Alarm, Reminder & Dose Check**  
   When a scheduled time arrives, SuaraUbat triggers a customizable alarm, pop-up notification, and automatic voice reminder. The senior taps **"Sudah Makan / Taken"** to log completion and prevent accidental double-dosing.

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
