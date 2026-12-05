// Offline rehearsal helper: serves the fake Anthropic API on a fixed port.
//   npx tsx tests/serve-fake-anthropic.mts  then  ANTHROPIC_BASE_URL=http://127.0.0.1:4599 ANTHROPIC_API_KEY=fake npm run dev
import { startFakeAnthropic } from "./fake-anthropic";

const fake = await startFakeAnthropic(Number(process.env.PORT || 4599));
console.log(`fake Anthropic API on ${fake.url}`);
