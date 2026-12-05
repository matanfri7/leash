// Tiny ANSI helpers for colorful stage output (no dependency).
const wrap = (open: number, close: number) => (s: string) =>
  process.stdout.isTTY || process.env.FORCE_COLOR ? `\x1b[${open}m${s}\x1b[${close}m` : s;

export const c = {
  bold: wrap(1, 22),
  dim: wrap(2, 22),
  red: wrap(31, 39),
  green: wrap(32, 39),
  yellow: wrap(33, 39),
  blue: wrap(34, 39),
  magenta: wrap(35, 39),
  cyan: wrap(36, 39),
  gray: wrap(90, 39),
  bgRed: wrap(41, 49),
  bgGreen: wrap(42, 49),
  bgYellow: wrap(43, 49),
};

export function banner(title: string, sub: string) {
  const line = "─".repeat(Math.max(title.length, sub.length) + 4);
  console.log(c.magenta(`┌${line}┐`));
  console.log(c.magenta("│  ") + c.bold(title.padEnd(line.length - 2)) + c.magenta("│"));
  console.log(c.magenta("│  ") + c.gray(sub.padEnd(line.length - 2)) + c.magenta("│"));
  console.log(c.magenta(`└${line}┘`));
}

export function indent(text: string, prefix = "   ") {
  return text
    .split("\n")
    .map((l) => prefix + l)
    .join("\n");
}

export function truncate(s: string, n = 220) {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > n ? one.slice(0, n) + "…" : one;
}
