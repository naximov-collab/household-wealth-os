/**
 * Console feed for the Scout brief. Redraws in place on a TTY.
 * A scheduled run with no console gets one line per step instead.
 */

const ESC = "\u001b[";

function paint(code, text) {
  return `${ESC}${code}m${text}${ESC}0m`;
}

function bar(pct, width) {
  const filled = Math.max(0, Math.min(width, Math.round(pct * width)));
  return `${"█".repeat(filled)}${"░".repeat(width - filled)}`;
}

function clip(text, width) {
  const s = String(text ?? "");
  if (s.length <= width) return s.padEnd(width);
  return `${s.slice(0, width - 1)}…`;
}

/**
 * @param {{ tty: boolean, silent: boolean, log?: (line: string) => void }} opts
 */
export function createFeed(opts) {
  const tty = opts.tty;
  const lines = [];
  const state = {
    symbol: "—",
    done: 0,
    total: 0,
    step: "arming",
    detail: "",
    role: "",
    music: opts.silent ? "off" : "on",
    ok: 0,
    fail: 0,
    started: Date.now(),
  };

  function push(line) {
    lines.push(line);
    if (lines.length > 8) lines.shift();
  }

  function frame() {
    const pct = state.total > 0 ? state.done / state.total : 0;
    const secs = Math.round((Date.now() - state.started) / 1000);
    const clock = `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;
    const head = paint("38;5;46", " SCOUT // BRIEF ");
    const music = state.music === "on" ? paint("38;5;213", " ♪ LIVE ") : paint("2", " ♪ OFF ");
    const rows = [
      `┌${"─".repeat(70)}┐`,
      `│${head}${clip("RETIREMENT FEED  ·  12-MONTH GATE", 42)}${music}│`,
      `│${clip(" long hold  ·  income / growth  ·  a high is not a sale", 70)}│`,
      `├${"─".repeat(70)}┤`,
      `│ ${paint("1", clip(state.symbol, 12))} ${clip(`${state.done}/${state.total}`, 11)} ${bar(pct, 28)} ${clip(`${Math.round(pct * 100)}%`, 5)} │`,
      `│ ${clip(state.step, 16)} ${clip(state.detail, 51)} │`,
      `│ ${clip(state.role, 68)} │`,
      `├${"─".repeat(70)}┤`,
      ...Array.from({ length: 8 }, (_, i) => `│ ${clip(lines[i] ?? "", 68)} │`),
      `├${"─".repeat(70)}┤`,
      `│ ${clip(`ok ${state.ok}   fail ${state.fail}   ${clock}`, 68)} │`,
      `└${"─".repeat(70)}┘`,
    ];
    return rows.join("\n");
  }

  let opened = false;
  function draw() {
    if (!tty) return;
    if (!opened) {
      process.stdout.write(`${ESC}?1049h${ESC}?25l${ESC}H`);
      opened = true;
    } else {
      process.stdout.write(`${ESC}H`);
    }
    process.stdout.write(frame());
  }

  return {
    set(partial) {
      Object.assign(state, partial);
      if (tty) draw();
    },
    note(line) {
      push(line);
      if (tty) draw();
      else opts.log?.(line);
    },
    close() {
      if (!opened) return;
      process.stdout.write(`${ESC}?25h${ESC}?1049l`);
      opened = false;
    },
  };
}
