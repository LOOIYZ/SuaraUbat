# SuaraUbat

SuaraUbat ("medicine voice") is a medicine label scanner for Malaysian patients. Take a photo of a clinic medicine bag, and the app extracts the dosage instructions and speaks them aloud in Malay (ms), Mandarin (zh), Cantonese (yue), and Tamil (ta) using the browser's Web Speech API.

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env.local` and set your ILMU API key:

   ```bash
   ILMU_API_KEY=your-ilmu-api-key     # required
   ILMU_BASE_URL=https://api.ilmu.ai/v1  # optional
   ILMU_MODEL=ilmu-vision-v1.3           # optional
   ```

3. Run the dev server:

   ```bash
   npm run dev
   ```

Then open http://localhost:3000.

## How it works

- The browser downsizes the photo (`src/lib/scan-image.ts`) and POSTs it as base64 to `/api/scan`.
- The API route (`src/app/api/scan/route.ts`) calls the ILMU API — an OpenAI-compatible `/chat/completions` endpoint — with the vision model, prompting it to OCR the label and decode Malaysian clinic abbreviations (OD/BD/TDS/QID/PRN/PC/AC) and translate the instructions.
- The structured JSON result (`src/lib/scan-result.ts`) is validated server-side before reaching the UI (`src/app/page.tsx`), which displays the dosage, meal timing, warnings, and per-language instructions, and offers text-to-speech playback (`src/lib/tts.ts`).

## Credits

- **ILMU API** — vision model powering the scan endpoint, accessed via ILMU's OpenAI-compatible API. Built with ILMUcode.
- Third-party libraries: [Next.js](https://nextjs.org), [React](https://react.dev), and [TypeScript](https://www.typescriptlang.org).
