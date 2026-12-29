i need to use all the functions of proxmark3 iceman, The Proxmark3 Iceman firmware and CLI client (maintained by the RFID Research Group) cover low-frequency (125/134 kHz) and high-frequency (13.56 MHz) RFID/NFC tasks—including detection, reading, sniffing, emulation/simulation, cloning, and security auditing—organized into command families like hw, lf, hf, and data. [1, 2, 3, 4, 5]


Main Command Families & Functions
- Hardware & diagnostics (hw): Check device state (hw status), firmware/hardware info (hw ver), and measure antenna tuning (hw tune). [1, 2]
- Low-frequency / LF (lf): Identify, read, sniff, simulate, and clone 125/134 kHz badges and transponders (such as EM410x/EM4x05/EM4x50, HID Prox, Indala, AWID, T55xx, Hitag, and animal IDs like FDX-B). [1, 2, 3]
- High-frequency / HF (hf): Scan, inspect, sniff, emulate, and test 13.56 MHz standards and cards—including ISO 14443A/B (14a, 14b), ISO 15693 (15), MIFARE (mf, mfu, mfp), iCLASS, LEGIC, Topaz, FIDO/FIDO2, and EMV analysis. [1, 2, 3, 4]
- Signal & trace analysis (data, trace): Plot captured waveforms (data plot), inspect protocol traces, and manage dumps/buffers. [1, 2, 3, 4]

Common Starting Commands
- hf search / lf search: Auto-detect tag protocols.
- hf tune: Continuously monitor HF antenna tuning while adjusting placement.
- lf em 410x reader / lf hid reader: Read common LF access credentials.
- hf mf chk / hf mf dump / hf mf restore: Key checks, memory dumps, and restores on authorized MIFARE Classic cards (plus automated workflows depending on build/version).
- <command> -h: Print options, flags, and usage examples for any subcommand. [1, 2, 3, 4, 5, 6]
For a quick lookup table, see the Proxmark3 Command Cheatsheet for the Iceman Client, or check the RfidResearchGroup/proxmark3 repository for build-specific docs and updates. [1, 2, 3]




If you tell me your card or chip type (for example, EM4100, T5577, MIFARE Classic, or Ultralight) and goal (reading, cloning, simulating, or auditing), I can give you the exact command sequence.

To build macOS software for a **Proxmark3 Easy**, you should **not** write a custom USB/RF driver from scratch. Instead, use a two-layer stack:

1. **Hardware & Protocol Layer:** **RRG / Iceman Proxmark3** (`RfidResearchGroup/proxmark3`) compiled with the **`PM3GENERIC`** (`--with-generic`) flag. *(The default build targets `PM3RDV4` and will not boot properly on a Proxmark3 Easy.)*
2. **Application Layer (macOS):** Wrap the Iceman `pm3` CLI binary as a subprocess from **Swift / SwiftUI** (best for a native macOS app) or **Python 3 / Tauri** (fastest for prototyping and parsing). Your app sends non-interactive commands (`pm3 -p <port> -c "<cmd>"`) and parses the structured stdout.

proxmark3 /dev/tty.usbmodem203NTGYAA2712 --flash --unlock-bootloader --image /usr/local/share/proxmark3/firmware/bootrom.elf --image /usr/local/share/proxmark3/firmware/fullimage.elf
```markdown
# AGENTS.md — Proxmark3 Easy macOS RFID Reader

## 1. Project Overview
This project is a macOS application that interfaces with a **Proxmark3 Easy** hardware device to detect, read, and parse Low-Frequency (125 kHz) and High-Frequency (13.56 MHz) RFID/NFC cards.

### Core Architectural Principle
**Never implement raw USB/CDC binary framing to the Proxmark3 ARM/FPGA directly.**
All hardware communication MUST be delegated to the **RRG / Iceman `pm3` CLI client** running as a managed child process. Our application is a clean macOS wrapper responsible for:
1. Auto-discovering the Proxmark3 USB CDC serial port (`/dev/cu.usbmodem*`).
2. Executing non-interactive `pm3` commands or managing a persistent `pm3` session.
3. Stripping ANSI escape codes and parsing `pm3` stdout into typed JSON/struct models (UID, ATQA, SAK, card type, sector data).
4. Enforcing single-flight serial access (mutex/queue) so concurrent UI actions never collide on the serial port.

---

## 2. Hardware & Firmware Constraints (CRITICAL)
Agents must strictly respect these hardware facts when generating setup scripts, build instructions, or troubleshooting docs:

* **Target Hardware:** Proxmark3 Easy (512 KB flash, `AT91SAM7S512` MCU).
* **Mandatory Platform Flag:** `PM3GENERIC` (via Homebrew: `--with-generic`).
  * **NEVER** use the default `PM3RDV4` build/firmware. Flashing RDV4 firmware onto a Proxmark3 Easy causes boot failure.
* **Firmware/Client Version Lock:** The `pm3` host client version MUST match the firmware flashed on the Proxmark3 Easy. Always check `hw version` if communication fails.
* **macOS Serial Port Naming:**
  * Use `/dev/cu.usbmodemiceman*` (or `/dev/cu.usbmodem*`) — **prefer `/dev/cu.*` over `/dev/tty.*`** for outgoing serial connections on macOS to avoid carrier-detect blocking.

---

## 3. Recommended Tech Stack
Choose one of the following stacks (do not mix them unless explicitly instructed):

* **Option A (Native macOS App — Recommended for Distribution):**
  * **Language/UI:** Swift 5.9+ / SwiftUI (macOS 13+)
  * **Process Bridge:** `Foundation.Process` + `Pipe` (async/await)
  * **Serial Discovery:** `IOKit` or globbing `/dev/cu.usbmodem*`
* **Option B (Rapid Prototyping / CLI / Web UI):**
  * **Backend:** Python 3.11+ (`asyncio.create_subprocess_exec` or `pexpect`)
  * **UI:** Textual (TUI), PyQt6, or FastAPI + lightweight web frontend

---

## 4. macOS Environment Setup Commands
If setting up a fresh macOS machine (Apple Silicon or Intel), use Homebrew with the RRG/Iceman tap:

```bash
# 1. Tap the RRG/Iceman repository
brew tap RfidResearchGroup/proxmark3

# 2. Install for Proxmark3 Easy (GENERIC platform)
# Note: --without-readline avoids terminal input hangs on some macOS setups
brew install proxmark3 --with-generic --without-readline

# 3. Verify hardware connection
ls /dev/cu.usbmodem*

# 4. Flash matching bootrom + fullimage (if needed)
# Hold the physical button on the Proxmark3 Easy while plugging in USB to enter bootloader mode
pm3-flash-bootrom
pm3-flash-fullimage

```

---

## 5. `pm3` Command Interface & Parsing Rules

### Non-Interactive Execution Pattern

For single-shot reads, invoke `pm3` with `-p` (port) and `-c` (command) to avoid interactive prompt hangs:

```bash
pm3 -p /dev/cu.usbmodemiceman1 -c "hf search"

```

### Standard Read Commands

| Goal | `pm3` Command | Key Fields to Parse |
| --- | --- | --- |
| Check device health | `hw status` / `hw version` | Client/OS version match, antenna tuning (`hw tune`) |
| Auto-detect HF card (13.56 MHz) | `hf search` | Card family (ISO14443-A/B, ISO15693, FeliCa), UID |
| Read ISO 14443-A details | `hf 14a reader` | `UID`, `ATQA`, `SAK`, `ATS`, magic card flags |
| Auto-detect LF card (125 kHz) | `lf search` | Chipset (EM410x, HID Prox, Indala, T55xx), Card ID |
| Fast continuous polling | Persistent `pm3` stdin pipe | Avoids ~500ms USB reconnect overhead per read |

### Output Parsing Requirements

1. **Strip ANSI Colors First:** `pm3` outputs ANSI color codes (`\x1b\[[0-9;]*m`). Always sanitize stdout before running regex parsers.
2. **Handle "No Tag Found" Gracefully:** Absence of a card is a normal state, not an application crash. Return a typed `NoCardDetected` result.
3. **Timeouts:** Always apply a hard timeout (e.g., `5–10 seconds`) to every `pm3` subprocess call so a hung serial port never freezes the UI.

---

## 6. Concurrency, State, & Error Handling

* **Serial Mutex:** Only ONE `pm3` process may hold `/dev/cu.usbmodem*` at a time. Opening a second process while the port is busy will fail with `Resource busy`.
* **Graceful Shutdown:** On app quit (`SIGINT`/`SIGTERM`), terminate any active `pm3` child process cleanly so the RF field turns off and the serial port is released.
* **macOS Sandboxing Note:** If building a Swift/macOS `.app` bundle, **disable App Sandbox** (or configure appropriate entitlements) because sandboxed apps cannot freely spawn external Homebrew binaries or access `/dev/cu.usbmodem*`.

---

## 7. Testing & Mocking Strategy

Agents and CI pipelines will not have a physical Proxmark3 Easy attached. All parsing and UI logic MUST be testable offline:

1. **Abstract the Transport:** Define a `PM3Transport` interface/protocol with a `run(command: String) -> String` method.
2. **Fixture-Based Unit Tests:** Store real sanitized `pm3` stdout captures in `tests/fixtures/` (e.g., `hf_search_mifare_classic.txt`, `hf_search_desfire.txt`, `lf_search_em410x.txt`, `no_card.txt`).
3. **Mock Transport:** Inject a `MockPM3Transport` during unit/UI tests to verify regex parsers, state transitions, and error handling without hardware.

Yes—you can build browser-based software for a USB Proxmark3 Easy, and there are **two distinct architectures** depending on whether you want **full Iceman feature parity** or a **zero-install pure-browser app**.

The key technical constraint to know upfront: the Proxmark3 hardware does **not** accept plain text commands (like `hf search`) over USB serial. The `pm3` host client translates text commands into a binary packet protocol (`PacketCommandNG` / `PacketCommandOLD`) before sending them over USB CDC.

---

## Architecture Comparison

| Feature | Option A: Local Bridge + Web UI *(Recommended)* | Option B: Pure Browser (Web Serial API) |
| --- | --- | --- |
| **How it talks to PM3** | Browser ↔ WebSocket ↔ Local Server ↔ `pm3` CLI | Browser (`navigator.serial`) ↔ USB CDC directly |
| **Browser Support** | Any browser (Chrome, Safari, Firefox, Arc) | **Chromium only** (Chrome, Edge, Brave — no Safari/Firefox) |
| **Protocol Coverage** | **100%** of Iceman `pm3` commands out of the box | Only the binary commands you manually implement (or compile to WASM) |
| **Setup Friction** | Requires running a tiny local Node/Python daemon | Zero install (just open a URL and click "Connect") |
| **Development Effort** | Low (hours to a working MVP) | High (must handle binary framing, CRC, and RF state) |

---

## Option A: Local Bridge + Web UI (Best for Fast, Complete Builds)

If you want a clean web dashboard that immediately supports every LF/HF card type (MIFARE, DESFire, FeliCa, EM410x, HID Prox, EMV) without reimplementing low-level binary framing, run a lightweight local bridge on macOS that wraps the Iceman `pm3` binary.

**Recommended Stack:**

* **Frontend:** **React + TypeScript + Vite** (with **Tailwind CSS** for UI and **`xterm.js`** if you want an embedded live `pm3` console).
* **Local Bridge:** **Node.js (TypeScript)** with `ws` (WebSockets) + `node:child_process` (or **Python + FastAPI**).
* **Validation:** **Zod** to type-check parsed card payloads (`UID`, `ATQA`, `SAK`, card family) before sending them over WebSockets to the browser.
* **Hardware Layer:** RRG/Iceman `pm3` installed via Homebrew (`--with-generic`).

**Data Flow:**
`Browser UI` → `ws://localhost:8080` → `Node.js Bridge (serial mutex)` → `pm3 -p /dev/cu.usbmodem* -c "hf search"` → `ANSI-stripped JSON` → `Browser UI`.

---

## Option B: Pure Browser via Web Serial API (Zero-Install)

If you want users to plug in a Proxmark3 Easy, open a webpage, and read cards with nothing installed locally, you can use the browser's **Web Serial API** (`navigator.serial`).

**Recommended Stack:**

* **Frontend:** **React + TypeScript + Vite** (must be served over `HTTPS` or `localhost` for Web Serial permissions).
* **Hardware Transport:** **Web Serial API** (`navigator.serial.requestPort()` filtering for the Proxmark3 USB VID/PID).
* **Protocol Layer (Pick One):**
1. **Custom TypeScript/JS Framer:** Implement the specific `PacketCommandNG` binary frames you need (e.g., ISO 14443-A or ISO 15693). Projects like **`g3gg0/ProxmarkWebSerial`** use this approach with **Kaitai Struct** to read tags, sniff traffic, and flash firmware directly from Chrome.
2. **WebAssembly (WASM) Port:** Compile the C `pm3` client to WASM via **Emscripten** and pipe its I/O to `xterm.js` and Web Serial. Community efforts like **`proxmark3.app`** are pushing this model forward, though full WASM ports are still more complex to maintain than a local bridge.



---

## Which Should You Choose?

* Choose **Option A (React/TS + Node.js WebSocket Bridge)** if your goal is a reliable macOS tool you can build quickly with full card-reading coverage.
* Choose **Option B (Web Serial + TypeScript)** if zero-install distribution is a hard requirement and you only need a narrow set of card protocols (like basic UID reading).


If you need **all** functions of Proxmark3 Iceman (`hw`, `lf`, `hf`, `data`, `trace`, dumps, and crypto), a **WebAssembly (WASM) Port** is decisively better than a Custom TypeScript/JS Framer.

A **Custom TypeScript/JS Framer** is a dead end for full feature parity—even with an AI agent. The Iceman `pm3` client is not just a thin serial wrapper; it contains hundreds of thousands of lines of C/C++ for LF signal demodulation (ASK/FSK/PSK), protocol state machines (MIFARE, DESFire, iCLASS, HID, EMV, FeliCa), cryptographic solvers, and trace decoders. Having an AI agent rewrite all of that in TypeScript will produce subtle bit-level bugs and immediately drift out of sync with Iceman firmware updates.

---

## Side-by-Side Comparison (For AI-Agent Implementation)

| Dimension | Custom TypeScript/JS Framer | WebAssembly (WASM) Port |
| --- | --- | --- |
| **Coverage of Iceman commands** | Low (you must manually implement every single command) | **~95%+** (compiles the real Iceman C client via Emscripten) |
| **Firmware compatibility** | Fragile (breaks when upstream `PacketCommandNG` structs change) | **High** (compiled directly from the matching Iceman repo tag) |
| **AI Agent difficulty** | **High** (massive surface area, endless protocol edge cases) | **Medium** (hard build/glue setup, but zero protocol rewrites) |
| **Main engineering hurdle** | Reimplementing DSP, demodulation, and crypto in TS | Bridging Emscripten C I/O to **Web Serial**, **virtual FS**, and **WASM SIMD** |

---

## What Your AI Agent Must Handle for a WASM Port

Community work on `RfidResearchGroup/proxmark3` (such as Issue #2667 and `proxmark3.app`) has already proven the Iceman C client can compile to WASM with Emscripten (`emmake make SKIPREADLINE=1 SKIPREVENGTEST=1`) and pipe stdio to **`xterm.js`**. However, there are **four specific gaps** your AI agent will need to solve:

1. **Serial Transport (`uart_posix.c` → Web Serial API):**
The native C client opens `/dev/cu.usbmodem*` using blocking POSIX `read()`/`write()`. In the browser, your agent must replace the UART backend with an **Asyncify** or **Web Worker + SharedArrayBuffer** bridge that talks to `navigator.serial` (Chromium-only: Chrome, Edge, Brave).
2. **Virtual Filesystem (Dumps, Keys, & Dictionaries):**
Commands like `hf mf dump`, `hf mf chk`, and `lf t55xx dump` read and write files on disk. Your agent must wire Emscripten's **MEMFS / IDBFS** to a browser UI so users can upload `.dic` keyfiles and download `.bin`/`.json` dumps.
3. **CPU-Heavy Crypto & SIMD (`hardnested`):**
Native x86/ARM SIMD intrinsics (AVX2/NEON) used in MIFARE `hardnested` attacks do not compile 1:1 to browser WASM without enabling **WASM SIMD** (`-msimd128`) or falling back to scalar C.
4. **Replacing Qt `data plot`:**
Iceman's native `data plot` opens a Qt desktop window, which cannot run in WASM. Your agent will need to intercept the `GraphBuffer` array from WASM memory and render the waveform on an HTML5 `<canvas>` (e.g., using uPlot or Chart.js).

---

## Practical Recommendation Before You Start

* **Choose WASM + Web Serial** if **zero-install browser distribution** (opening a URL in Chrome and plugging in a Proxmark3 Easy) is a hard requirement. Have your AI agent start from the existing `xianglin1998/proxmark3` `webassembly` branch reference rather than from scratch.
* **Reconsider a Local WebSocket Bridge** if this is primarily for your own macOS machine: wrapping the native Homebrew `pm3` binary behind a tiny local Node.js WebSocket server gives you **100% of Iceman** (including full native speed, `hardnested`, and direct filesystem access) in a fraction of the time, with zero Emscripten toolchain headaches.
