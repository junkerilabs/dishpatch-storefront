import { type ChildProcess, execFile, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { promisify } from "node:util";

const run = promisify(execFile);
// The broker of the backend's docker compose. Its image has the two command
// line clients used here, so nothing has to be installed.
const broker = process.env.E2E_BROKER_CONTAINER ?? "dishpatch-mosquitto-1";

/**
 * Gives a printer its first login on the broker, as support does for a
 * restaurant, with the login the backend itself uses there. The backend takes
 * away a login whose printer no restaurant has added, within a minute.
 */
export async function giveFirstLogin(cpuId: string, password: string) {
  await run("docker", [
    ...["exec", broker, "sh", "-c"],
    'mosquitto_ctrl -h localhost -u "$MQTT_WORKER_USERNAME" -P "$MQTT_WORKER_PASSWORD" dynsec createClient "$1" -p "$2"',
    ...["sh", cpuId, password],
  ]);
}

/** One page as it came out of the printer. */
export type Page = { ticket: string; text: string };

/**
 * Plays a cloud printer on the real local broker: it signs in with its own
 * login, reads the jobs on its own topic, answers each as the printer's
 * manual says (received, then printed) and sends its status every few
 * seconds. No paper comes out: what it would print is kept as text.
 */
export class PretendPrinter {
  readonly pages: Page[] = [];
  private listener?: ChildProcess;
  private beat?: NodeJS.Timeout;
  // Four hex digits: faults in the low byte, and bit 11 for a network cable.
  private state = "8800";

  readonly cpuId: string;
  private password = "";

  constructor(cpuId: string) {
    this.cpuId = cpuId;
  }

  /** Signs in. Fails when the broker refuses the login. */
  async switchOn(password: string) {
    this.password = password;
    // A terminal (-t), or the client keeps its lines back until it has many.
    const listener = spawn("docker", [
      ...["exec", "-t", broker, "mosquitto_sub", ...this.login()],
      ...["-t", `Prn${this.cpuId}`, "-q", "2", "-F", "%x", "-d"],
      // What the broker says for the printer when its power is cut.
      ...["--will-topic", "heartbeat", "--will-payload", `0;[${this.cpuId}]`],
    ]);
    this.listener = listener;
    await new Promise<void>((resolve, reject) => {
      const refused = (why: unknown) =>
        reject(new Error(`The broker refused ${this.cpuId}: ${why}`));
      listener.on("exit", (code) => refused(`the client ended (${code})`));
      createInterface({ input: listener.stdout }).on("line", (line) => {
        if (/^Subscribed/.test(line)) resolve();
        if (/^(Connection )?error/i.test(line)) refused(line);
        if (/^[0-9a-f]{8,}$/i.test(line))
          void this.print(Buffer.from(line, "hex"));
      });
    });
    await this.heartbeat();
    this.beat = setInterval(() => void this.heartbeat(), 5_000);
  }

  /** What is wrong with it, in the printer's own bits; 0 is nothing. */
  async trouble(bits: number) {
    this.state = (0x8800 | bits).toString(16);
    await this.heartbeat();
  }

  /** Pulls the plug: the broker notices and says so. */
  async switchOff() {
    clearInterval(this.beat);
    this.listener?.removeAllListeners("exit");
    this.listener?.kill("SIGKILL");
    // The client lives in the container: end it there, without a goodbye.
    await run("docker", [
      ...["exec", broker, "pkill", "-9", "-f", `Prn${this.cpuId}`],
    ]).catch(() => undefined);
  }

  /** The newest page whose text matches, or undefined. */
  page(text: RegExp) {
    return this.pages.findLast((page) => text.test(page.text));
  }

  private login() {
    return ["-h", "localhost", "-u", this.cpuId, "-P", this.password];
  }

  private async say(topic: string, message: string) {
    await run("docker", [
      ...["exec", broker, "mosquitto_pub", ...this.login()],
      ...["-t", topic, "-q", "1", "-m", message],
    ]);
  }

  private heartbeat() {
    return this.say(
      "heartbeat",
      `2;[${this.cpuId}];${this.state};-61;35;2026-12-29 12:00:00`,
    ).catch(() => undefined);
  }

  /** A job: a flag, the topic to answer on, the ticket, then the page. */
  private async print(frame: Buffer) {
    const topicEnd = frame.indexOf(0, 1);
    const ticketEnd = frame.indexOf(0, topicEnd + 1);
    const topic = frame.toString("ascii", 1, topicEnd) || "PrintSuccess";
    const ticket = frame.toString("ascii", topicEnd + 1, ticketEnd);
    const from = `[${this.cpuId}];${this.state}`;
    this.pages.push({ ticket, text: readable(frame.subarray(ticketEnd + 1)) });
    await this.say(topic, `3;${from};${ticket}-Received`);
    await this.say(topic, `4;${from};${ticket}`);
  }
}

/** The words of a page: printable letters and line ends, and no commands. */
function readable(page: Buffer) {
  let text = "";
  for (let at = 0; at < page.length; at++) {
    const byte = page[at];
    // ESC and GS start a command, and the letter after it is part of it.
    if (byte === 0x1b || byte === 0x1d) at++;
    else if (byte === 0x0a) text += "\n";
    else if (byte >= 0x20 && byte < 0x7f) text += String.fromCharCode(byte);
  }
  return text;
}
