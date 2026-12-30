# Proxmark3 Iceman Workbench (macOS & Windows Local Bridge + Web UI)
<img width="1283" height="776" alt="image" src="https://github.com/user-attachments/assets/10120d54-7a59-41c6-8eb6-f6e5b41b4283" />

A full-featured **macOS and Windows** web dashboard and local WebSocket bridge for the **Proxmark3 Easy** running **RRG / Iceman** firmware. Instead of reimplementing low-level USB CDC binary framing, the Node.js bridge wraps the native Iceman `proxmark3` (`pm3`) CLI in a persistent flushed session with single-flight serial locking, ANSI stripping, Zod-validated JSON parsing, and real-time streaming to the browser.

## Architecture

```text
Browser UI (React + TypeScript + Vite + Tailwind CSS + xterm.js)
        │  WebSocket (ws://localhost:8080/ws) + REST (/api/*)
        ▼
Local Node.js Bridge (TypeScript + ws + Zod + SerialMutex)
        │  Persistent child_process (`proxmark3 -p <port> -f`)
        ▼
RRG / Iceman `pm3` CLI  ──►  USB CDC (/dev/cu.usbmodem* or COM*)  ──►  Proxmark3 Easy (PM3GENERIC)
```

### Workspace Layout

- **`vendor/pm3`**: Self-contained compiled RRG / Iceman Proxmark3 CLI (`bin/proxmark3`, `bin/pm3`, `bin/pm3-flash-*`), `PM3GENERIC` + `LED_ORDER=PM3EASY` firmware (`share/proxmark3/firmware/bootrom.elf`, `fullimage.elf`), dictionaries, Lua/Python scripts, and resources (Apple Silicon macOS).
- **`vendor/pm3-win`**: Self-contained compiled Windows x64 (`UCRT64`) RRG / Iceman Proxmark3 CLI (`bin/proxmark3.exe` + required runtime DLLs), `PM3GENERIC` + `LED_ORDER=PM3EASY` firmware (`share/proxmark3/firmware/bootrom.elf`, `fullimage.elf`), dictionaries, scripts, and resources.
- **`packages/shared`** (`@pm3/shared`): Shared Zod schemas (`CardResult`, `HwVersion`, `HwTune`, `TraceFrame`, `WaveformData`, `ApduResponse`, WebSocket RPC messages), ANSI escape stripper, stdout regex parsers, and `proxmark3 -m` command catalog parser.
- **`apps/bridge`** (`@pm3/bridge`): Local HTTP + WebSocket server (`localhost:8080`) featuring:
  - `PersistentPM3Transport` with deterministic `rem` sentinel framing, single-flight `SerialMutex`, live chunk streaming, hard timeouts, and `Ctrl+C` abort.
  - `MockPM3Transport` for offline testing and live **Demo / Mock Hardware Mode** in the UI.
  - Cross-platform serial port discovery: macOS `ioreg` (`/dev/cu.*`), Windows CIM (`COM*` with USB VID/PID matching), and Linux (`/dev/ttyACM*`), distinguishing real Proxmark3 devices (`0x9AC4` / `0x2D2D`) from other USB serial devices.
  - OS-aware binary & firmware resolution (`vendor/pm3-win` on Windows, `vendor/pm3` on macOS, overridable via `PM3_BIN` and `PM3_FIRMWARE_DIR`).
  - Installed firmware safety checker (blocks flashing if `PM3RDV4` firmware is detected instead of `PM3GENERIC`).
  - Local file & history manager (`./data/dumps`, `./data/keys`, `./data/history.json`).
  - Dynamic command catalog loader (`proxmark3 -m`).
- **`apps/web`** (`@pm3/web`): React + Vite + Tailwind CSS + `xterm.js` workbench with 6 specialized tabs + docked live `pm3` console.
- **`tests/`**: Fixture-based Vitest unit tests (`tests/fixtures/*.txt`) covering card/hardware/trace/APDU/waveform/catalog parsers, Windows COM port parsing, Zod validation, `SerialMutex`, and `MockPM3Transport`.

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

This repository bundles precompiled **`PM3GENERIC` (`LED_ORDER=PM3EASY`)** Iceman clients and matching firmware for both platforms:

- **macOS (Apple Silicon):** `vendor/pm3/bin/proxmark3` + `vendor/pm3/share/proxmark3/firmware/{bootrom.elf,fullimage.elf}`
- **Windows (x64):** `vendor/pm3-win/bin/proxmark3.exe` + `vendor/pm3-win/share/proxmark3/firmware/{bootrom.elf,fullimage.elf}`
- Override either path via `PM3_BIN` and `PM3_FIRMWARE_DIR`.

To flash your Proxmark3 Easy so its on-device firmware matches the bundled CLI:

```bash
# macOS:
./vendor/pm3/bin/pm3 --list
./vendor/pm3/bin/pm3-flash-bootrom
./vendor/pm3/bin/pm3-flash-fullimage
```

```powershell
# Windows (replace COM3 with your Proxmark3 port):
.\vendor\pm3-win\bin\proxmark3.exe -p COM3 --flash --unlock-bootloader `
  --image .\vendor\pm3-win\share\proxmark3\firmware\bootrom.elf `
  --image .\vendor\pm3-win\share\proxmark3\firmware\fullimage.elf
```

You can also flash directly from the **Hardware & Flash** tab in the Web UI.

*(Optional fallback on macOS: `brew tap RfidResearchGroup/proxmark3 && brew install --build-from-source proxmark3 --with-generic`.)*

### Troubleshooting Proxmark3 Easy USB Detection

If LEDs light up on the Proxmark3 Easy but no port appears:

1. **Use the SIDE micro-USB port** (on the long edge of the board — Data + Power). The **bottom/end** micro-USB port (on the short edge) is **power-only** and will never enumerate.
2. **Use a data-capable micro-USB cable** (not a charge-only cable).
3. **Connect directly to your computer** (bypassing monitor/unpowered USB hubs if enumeration fails).
4. **Verify port identity**: Use the Workbench port picker (verified Proxmark3 ports are marked with `★ PM3`). On macOS prefer `/dev/cu.usbmodem*`; on Windows check `COM*` (VID `9AC4` / `2D2D`).

---

## Quick Start

### Prerequisites

- macOS (Apple Silicon or Intel) or Windows 10/11 (x64)
- Node.js 20+ and `pnpm` (`corepack enable`)

### Install & Run

```bash
# Install workspace dependencies
pnpm install

# Build shared workspace package (required on first run)
pnpm --filter @pm3/shared build

# Start both the local Node.js bridge (port 8080) and Vite React UI (port 5173)
pnpm dev
```

Open **http://localhost:5173** in any browser (Chrome, Edge, Safari, Firefox, Arc).

- If a Proxmark3 is plugged in (`/dev/cu.usbmodem*` on macOS or `COM*` on Windows) with matching firmware, the bridge connects automatically.
- If no hardware is connected (or firmware needs updating), the bridge starts in **Demo / Mock Hardware Mode** so you can immediately explore every panel with virtual cards (MIFARE Classic, DESFire, EMV Visa, FeliCa, EM410x, HID Prox, T5577).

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
