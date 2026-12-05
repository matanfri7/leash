// Offline rehearsal helper: serves the fake Gemini API on a fixed port.
//   npx tsx tests/serve-fake-gemini.mts  then  GEMINI_BASE_URL=http://127.0.0.1:4599 GEMINI_API_KEY=fake npm run dev
import { startFakeGemini } from "./fake-gemini";

const fake = await startFakeGemini(Number(process.env.PORT || 4599));
console.log(`fake Gemini API on ${fake.url}`);
