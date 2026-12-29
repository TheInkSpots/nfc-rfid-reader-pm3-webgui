# Proxmark3 Iceman Workbench (macOS Local Bridge + Web UI)
<img width="1283" height="776" alt="image" src="https://github.com/user-attachments/assets/10120d54-7a59-41c6-8eb6-f6e5b41b4283" />

A full-featured macOS web dashboard and local WebSocket bridge for the **Proxmark3 Easy** running **RRG / Iceman** firmware. Instead of reimplementing low-level USB CDC binary framing, the Node.js bridge wraps the native Iceman `proxmark3` (`pm3`) CLI in a persistent flushed session with single-flight serial locking, ANSI stripping, Zod-validated JSON parsing, and real-time streaming to the browser.

## Architecture

```text
Browser UI (React + TypeScript + Vite + Tailwind CSS + xterm.js)
        │  WebSocket (ws://localhost:8080/ws) + REST (/api/*)
        ▼
Local Node.js Bridge (TypeScript + ws + Zod + SerialMutex)
        │  Persistent child_process (`proxmark3 -p /dev/cu.usbmodem* -f`)
        ▼
RRG / Iceman `pm3` CLI  ──►  USB CDC (/dev/cu.usbmodem*)  ──►  Proxmark3 Easy (PM3GENERIC)
```

### Workspace Layout

- **`vendor/pm3`**: Self-contained compiled RRG / Iceman Proxmark3 CLI (`bin/proxmark3`, `bin/pm3`, `bin/pm3-flash-*`), `PM3GENERIC` + `LED_ORDER=PM3EASY` firmware (`share/proxmark3/firmware/bootrom.elf`, `fullimage.elf`), dictionaries, Lua/Python scripts, and resources (built from Iceman `v4.23346-2675-gf65e78d85` for Apple Silicon macOS). The bridge automatically uses this bundled CLI and firmware first, falling back to Homebrew only if absent.
- **`packages/shared`** (`@pm3/shared`): Shared Zod schemas (`CardResult`, `HwVersion`, `HwTune`, `TraceFrame`, `WaveformData`, `ApduResponse`, WebSocket RPC messages), ANSI escape stripper, stdout regex parsers, and `proxmark3 -m` command catalog parser.
- **`apps/bridge`** (`@pm3/bridge`): Local HTTP + WebSocket server (`localhost:8080`) featuring:
  - `PersistentPM3Transport` with deterministic `rem` sentinel framing, single-flight `SerialMutex`, live chunk streaming, hard timeouts, and `Ctrl+C` (`SIGINT`) abort.
  - `MockPM3Transport` for offline testing and live **Demo / Mock Hardware Mode** in the UI.
  - macOS `ioreg` serial port discovery (distinguishes real Proxmark3 devices from non-PM3 USB CDC devices like monitors).
  - Installed firmware safety checker (blocks flashing if `PM3RDV4` firmware is detected instead of `PM3GENERIC`).
  - Local file & history manager (`./data/dumps`, `./data/keys`, `./data/history.json`).
  - Dynamic command catalog loader (`proxmark3 -m`).
- **`apps/web`** (`@pm3/web`): React + Vite + Tailwind CSS + `xterm.js` workbench with 6 specialized tabs + docked live `pm3` console.
- **`tests/`**: Fixture-based Vitest unit tests (`tests/fixtures/*.txt`) covering card/hardware/trace/APDU/waveform/catalog parsers, Zod validation, `SerialMutex`, and `MockPM3Transport`.

---

## Features

1. **Scanner & Card Inspector (`HF` / `LF` / `Dual`)**
   - One-click `hf search`, `lf search`, `auto`, `hf 14a reader`, `emv scan`, `hf mfdes info`, `hf felica info`, and `lf t55xx detect`.
   - **Continuous Auto-Poll** toggle (HF, LF, or Dual) with deduplicated persistent scan history.
   - Structured Zod-validated inspector for UID, ATQA, SAK, ATS, PRNG, Magic card flags, EMV AIDs/PAN/expiry, DESFire apps, FeliCa IDm/PMm/System Code, and LF EM410x/HID Prox/T55xx details.
2. **MIFARE, LF & ISO 7816-4 APDU Lab**
   - **MIFARE Classic / Ultralight / DESFire**: `hf mf autopwn`, `chk`, `dump`, `restore`, `cload`, `sim`, `hf mfu`, `hf mfdes`, `hf felica`, `hf 15`, `hf iclass`.
   - **EMV & ISO 7816-4 APDU Composer** (aligned with [doc/BASIC.md](doc/BASIC.md)): CLA/INS/P1/P2/Data/Le builder with auto-calculated `Lc`, one-click EMV (`PPSE` → `Select AID` → `GPO` → `Read Record`) and DESFire ISO-wrapped presets, and SW1/SW2 status decoding.
   - **LF 125/134 kHz**: EM410x, HID Prox (H10301 FC/CN & raw), T55x7 detect/dump/wipe, Indala, AWID, FDX-B.
3. **Signal Waveform & Protocol Trace (`data` / `trace`)**
   - Interactive HTML5 `<canvas>` waveform viewer with zoom/pan for LF/GraphBuffer samples (`lf read; data samples`, `data print`) plus a button to launch the native macOS Qt `data plot` window.
   - Decoded `trace list -t <protocol>` table with TX/RX direction badges, timestamps, hex payloads, CRC status, and annotations.
4. **Dumps, Keys & Scan History Manager**
   - Browse, upload, download, and delete `.bin` / `.eml` / `.json` dumps and `.dic` keyfiles stored under `./data/`.
   - Built-in **Hex & MIFARE Sector Viewer** highlighting Key A, Access Bits, and Key B in sector trailers.
   - Searchable persistent scan history with JSON export.
5. **Full Iceman Command Explorer**
   - Auto-populated from `proxmark3 -m` covering every command family (`hw`, `hf`, `lf`, `emv`, `nfc`, `smart`, `data`, `trace`, `analyse`, `mad`, `piv`, `wiegand`, `script`, `reveng`, `prefs`).
   - Instant search, category filtering, live `<command> -h` help viewer, and inline execution.
6. **Hardware Diagnostics, Antenna Tuning & Firmware Flasher**
   - `hw version` / `hw status` with Client-vs-OS version lock verification.
   - Live `hw tune` LF (125/134 kHz) & HF (13.56 MHz) voltage gauges and trend sparkline.
   - Firmware flasher (`bootrom.elf`, `fullimage.elf`, or both) with built-in **`PM3GENERIC` safety guard**.
7. **Live Embedded `xterm.js` Console + Demo/Mock Mode**
   - Resizable bottom terminal dock with ANSI color streaming, command history, and `Abort (^C)` interrupt.
   - Switch seamlessly between **USB Hardware** and **Demo / Mock** mode in the top bar to test every workflow offline.

---

## Bundled Proxmark3 Easy CLI & Firmware (`PM3GENERIC`)

> **Warning:** A **Proxmark3 Easy** (512 KB flash, `AT91SAM7S512`) **MUST** use **`PM3GENERIC`** firmware. Never flash `PM3RDV4` firmware onto a Proxmark3 Easy or it will fail to boot.

This repository bundles a precompiled **`PM3GENERIC` (`LED_ORDER=PM3EASY`)** Iceman client and matching firmware under `vendor/pm3/`:

- Binary: `vendor/pm3/bin/proxmark3` (auto-detected by the local bridge; override via `PM3_BIN`)
- Firmware: `vendor/pm3/share/proxmark3/firmware/{bootrom.elf,fullimage.elf}` (override via `PM3_FIRMWARE_DIR`)

To flash your Proxmark3 Easy so its on-device firmware matches the bundled CLI:

```bash
# 1. Verify USB connection (prefer /dev/cu.* on macOS)
./vendor/pm3/bin/pm3 --list
ls -la /dev/cu.usbmodem*

# 2. Flash matching PM3GENERIC bootrom + fullimage (or use the Hardware & Flash tab in the Web UI)
./vendor/pm3/bin/pm3-flash-bootrom
./vendor/pm3/bin/pm3-flash-fullimage
```

*(Optional fallback: if you prefer a system-wide Homebrew install instead of `vendor/pm3`, run `brew tap RfidResearchGroup/proxmark3 && brew install --build-from-source proxmark3 --with-generic`.)*

### Troubleshooting Proxmark3 Easy USB Detection on macOS

If LEDs light up on the Proxmark3 Easy but `pm3 --list` says `Waiting for Proxmark3 to appear...`:

1. **Use the SIDE micro-USB port** (on the long edge of the board — Data + Power). The **bottom/end** micro-USB port (on the short edge) is **power-only** and will never enumerate on macOS.
2. **Use a data-capable micro-USB cable** (not a charge-only cable).
3. **Connect directly to your Mac** (bypassing monitor/unpowered USB hubs if enumeration fails).
4. **Verify port identity**: Other USB devices (e.g. LG monitors) also appear as `/dev/cu.usbmodem*`. Use `pm3 --list` or the Workbench port picker (which marks verified Proxmark3 ports with `★ PM3`).

---

## Quick Start

### Prerequisites

- macOS (Apple Silicon or Intel)
- Node.js 20+ (`v22` tested) and `pnpm` (`corepack enable` or `brew install pnpm`)
- RRG / Iceman `proxmark3` installed via Homebrew (`--with-generic`) for real hardware

### Install & Run

```bash
# Install workspace dependencies
pnpm install

# Start both the local Node.js bridge (port 8080) and Vite React UI (port 5173)
pnpm dev
```

Open **http://localhost:5173** in any browser (Chrome, Safari, Firefox, Arc).

- If a Proxmark3 is plugged in on `/dev/cu.usbmodem*`, the bridge connects automatically.
- If no hardware is connected, the bridge starts in **Demo / Mock Hardware Mode** so you can immediately explore every panel with virtual cards (MIFARE Classic, DESFire, EMV Visa, FeliCa, EM410x, HID Prox, T5577).

---

## Testing & Verification

All parsers, Zod schemas, `SerialMutex`, and `MockPM3Transport` run completely offline with fixture captures in `tests/fixtures/`:

```bash
# Run fixture-based unit tests
pnpm test

# Type-check all packages
pnpm typecheck

# Production build (shared + bridge + web)
pnpm build
```
