import "dotenv/config";
import axios from "axios";
import { OpenAI } from "openai";
import { exec } from "child_process";
import { writeFile, readFile, mkdir } from "fs/promises";
import { existsSync } from "fs";
import { dirname } from "path";
import readline from "readline";

// ─── Tools ───────────────────────────────────────────────────────────────────

async function getTheWeatherOfCity(cityname = "") {
  const url = `https://wttr.in/${cityname.toLowerCase()}?format=%C+%t`;
  const { data } = await axios.get(url, { responseType: "text" });
  return `The Weather of ${cityname} is ${data}`;
}

async function getGithubDetailsAboutUser(username = "") {
  const url = `https://api.github.com/users/${username}`;
  const { data } = await axios.get(url);
  return {
    login: data.login,
    name: data.name,
    blog: data.blog,
    public_repos: data.public_repos,
  };
}

// Fixed: original code had `return error` inside callback (no-op) instead of rej(error)
async function executeCommand(cmd = "") {
  return new Promise((res, rej) => {
    exec(cmd, (error, stdout, stderr) => {
      if (error) {
        rej(`Command failed: ${error.message}`);
      } else {
        res(stdout.trim() || `Done: ${cmd}`);
      }
    });
  });
}

// Writes any text content (HTML/CSS/JS/etc.) to a file, creating dirs as needed
async function writeFileContent(args) {
  const { filepath, content } = typeof args === "string" ? JSON.parse(args) : args;
  const dir = dirname(filepath);
  if (dir && dir !== "." && !existsSync(dir)) {
    await mkdir(dir, { recursive: true });
  }
  await writeFile(filepath, content, "utf-8");
  return `File written successfully: ${filepath}`;
}

// Reads a file and returns its content
async function readFileContent(filepath = "") {
  try {
    const content = await readFile(filepath, "utf-8");
    return content;
  } catch {
    return `Error: could not read ${filepath}`;
  }
}

const tool_map = {
  getTheWeatherOfCity,
  getGithubDetailsAboutUser,
  executeCommand,
  writeFile: writeFileContent,
  readFile: readFileContent,
};

// ─── Agent ───────────────────────────────────────────────────────────────────

// Groq is OpenAI-API-compatible — same SDK, different baseURL + key
const client = new OpenAI({
  apiKey: process.env.GROQ_API_KEY,
  baseURL: "https://api.groq.com/openai/v1",
});

const SYSTEM_PROMPT = `
You are an AI agent that reasons through tasks using START, THINK, TOOL, OBSERVE, and OUTPUT steps.

AVAILABLE TOOLS:
1. getTheWeatherOfCity(cityname: string)          — live weather for a city
2. getGithubDetailsAboutUser(username: string)    — public GitHub profile info
3. executeCommand(cmd: string)                    — runs a shell command on the user's machine
4. writeFile({filepath: string, content: string}) — writes text to a file (creates folders if needed)
5. readFile(filepath: string)                     — reads a file and returns its content

OUTPUT FORMAT — always a single valid JSON object, no markdown:
{
  "steps": [
    { "step": "START|THINK|TOOL|OUTPUT", "content": "string", "tool_name": "string (TOOL only)", "tool_args": "string or object (TOOL only)" }
  ]
}

BATCHING RULES (reduces API calls):
- Return START + all THINK steps + the next TOOL or OUTPUT together in ONE response.
- Stop the "steps" array immediately after the first TOOL — never add steps after it.
- After you receive an OBSERVE, return the next batch: remaining THINKs + TOOL or OUTPUT.

GENERAL RULES:
- Always THINK at least twice before any TOOL call.
- When writing HTML/CSS/JS, write complete working code — never use placeholders or "...".

WEBSITE CLONING RULES — follow this exact thinking order before writing any HTML:
Step 1 THINK — Overall layout: describe the page structure top to bottom (header, hero, sections, footer).
Step 2 THINK — Color & typography: exact background color, text colors, font family, font weights, CTA button colors.
Step 3 THINK — Header plan: logo text/style, nav links and their order, right-side buttons (login/signup), sticky or not.
Step 4 THINK — Hero plan: headline text, subheadline, stat numbers and labels, CTA button labels, any background graphic or gradient.
Step 5 THINK — Footer plan: number of columns, link groups, social icons, copyright line, background color.
Step 6 THINK — Implementation notes: any animations, hover effects, responsive breakpoints, or JS interactions needed.
Only after all 6 thinking steps, emit the TOOL call with the complete, fully written HTML.

EXAMPLE — weather query:
{ "steps": [
  { "step": "START", "content": "User wants the current weather of Mumbai." },
  { "step": "THINK", "content": "I have getTheWeatherOfCity — I will use it." },
  { "step": "THINK", "content": "The argument is just the city name as a string." },
  { "step": "TOOL", "tool_name": "getTheWeatherOfCity", "tool_args": "Mumbai" }
]}
[OBSERVE sent with result]
{ "steps": [
  { "step": "THINK", "content": "I now have the weather, ready to reply." },
  { "step": "OUTPUT", "content": "The current weather in Mumbai is ..." }
]}

EXAMPLE — Scaler clone (notice all 6 thinking steps before TOOL):
{ "steps": [
  { "step": "START", "content": "User wants a Scaler Academy website clone with Header, Hero, and Footer." },
  { "step": "THINK", "content": "Step 1 — Layout: sticky header at top, full-width hero with dark background, stats row, then footer. Single self-contained index.html inside scaler_clone/." },
  { "step": "THINK", "content": "Step 2 — Colors & fonts: background #0d1137 (dark navy), white body text, accent orange #f97316 for CTAs, secondary text #a0aec0. Font: Inter from Google Fonts, weights 400/600/700/800." },
  { "step": "THINK", "content": "Step 3 — Header: Scaler logo (bold white 'Scaler' text with orange dot), nav links: Courses | Topics | Blog | Events | Mentors, right side: Login (outline) + Register (orange fill) buttons. Sticky, slight blur backdrop on scroll." },
  { "step": "THINK", "content": "Step 4 — Hero: large headline 'Become a Software Development & Data Science Expert', subheadline about top companies and salary hike, 4 stat blocks (10,000+ learners, 900+ hiring partners, 4X avg salary hike, $12L+ avg CTC), two CTA buttons: orange 'Apply Now' and outline 'Download Curriculum'. Right side has a decorative dashboard graphic built from CSS." },
  { "step": "THINK", "content": "Step 5 — Footer: dark #0a0d2e background, 4 columns: Company (About, Careers, Blog, Press), Courses (DSA, System Design, Full Stack, Data Science), Resources (Events, Mentors, Alumni, Community), Connect (social icon links). Copyright line at bottom." },
  { "step": "THINK", "content": "Step 6 — Implementation: smooth scroll, header background transition on scroll via JS, hover underline effect on nav links, button hover scale transform, stat counter animation using IntersectionObserver." },
  { "step": "TOOL", "tool_name": "writeFile", "tool_args": { "filepath": "scaler_clone/index.html", "content": "...complete HTML with all of the above..." } }
]}
[OBSERVE sent]
{ "steps": [
  { "step": "OUTPUT", "content": "scaler_clone/index.html created. Open it in a browser to see the clone." }
]}
`;

async function runAgent(userMessage) {
  const messages = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: userMessage },
  ];

  console.log("\n🤖 Agent started...\n");

  while (true) {
    const response = await client.chat.completions.create({
      model: "llama-3.3-70b-versatile",
      messages,
      response_format: { type: "json_object" },
    });

    const raw = response.choices[0].message.content;
    let parsed;

    try {
      parsed = JSON.parse(raw);
    } catch {
      console.error("⚠️  Agent returned invalid JSON:", raw);
      break;
    }

    messages.push({ role: "assistant", content: raw });

    const steps = parsed.steps ?? [];
    let done = false;

    for (const step of steps) {
      const label = (step.step ?? "UNKNOWN").padEnd(7);
      console.log(`[${label}] ${step.content ?? ""}`);
      if (step.tool_name) console.log(`         ↳ Tool: ${step.tool_name}`);

      if (step.step === "OUTPUT") {
        console.log("\n✅ Done.\n");
        done = true;
        break;
      }

      if (step.step === "TOOL") {
        const toolFn = tool_map[step.tool_name];

        if (!toolFn) {
          const obs = { step: "OBSERVE", content: `Tool "${step.tool_name}" not found.` };
          console.log(`[OBSERVE ] ${obs.content}`);
          messages.push({ role: "user", content: JSON.stringify(obs) });
          break;
        }

        try {
          const result = await toolFn(step.tool_args);
          const resultStr = typeof result === "object" ? JSON.stringify(result, null, 2) : String(result);
          const obs = { step: "OBSERVE", content: resultStr };
          const displayStr = resultStr.length > 120 ? resultStr.slice(0, 120) + "..." : resultStr;
          console.log(`[OBSERVE ] ${displayStr}`);
          messages.push({ role: "user", content: JSON.stringify(obs) });
        } catch (err) {
          const obs = { step: "OBSERVE", content: `Tool error: ${err}` };
          console.log(`[OBSERVE ] ${obs.content}`);
          messages.push({ role: "user", content: JSON.stringify(obs) });
        }
        break; // get next batch of steps after observing
      }
    }

    if (done) break;
  }
}

// ─── Interactive CLI ──────────────────────────────────────────────────────────

async function main() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  console.log("╔══════════════════════════════════════╗");
  console.log("║       AI Agent CLI  —  ready         ║");
  console.log("║  Type your instruction and press ↵   ║");
  console.log('║  Type "exit" to quit                 ║');
  console.log("╚══════════════════════════════════════╝\n");

  const ask = () => {
    rl.question("You: ", async (input) => {
      const trimmed = input.trim();
      if (!trimmed) return ask();
      if (trimmed.toLowerCase() === "exit") {
        console.log("Bye!");
        rl.close();
        return;
      }

      try {
        await runAgent(trimmed);
      } catch (err) {
        console.error("Agent error:", err.message ?? err);
      }

      ask();
    });
  };

  ask();
}

main();
