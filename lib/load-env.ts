// Load env for standalone scripts (tsx). Next.js loads these files itself.
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });
