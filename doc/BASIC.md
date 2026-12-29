An **IC (Integrated Circuit) card**—formally defined under standards such as **ISO/IEC 7816** (contact) and **ISO/IEC 14443 / 18092** (contactless)—is a self-contained microcomputer or protected memory module embedded in a plastic substrate. What is stored inside depends on whether the card is a **memory card** (wired logic with fixed state machines, such as legacy MIFARE Classic or SLE4442) or a **microprocessor smart card** (a full Secure Element running an operating system, such as EMV bank cards, Octopus/FeliCa transit cards, or PIV enterprise badges).

---

## 1. Hardware & Memory Architecture

A microprocessor IC card integrates a CPU, a dedicated cryptographic co-processor, and three distinct memory regions connected over an internal bus.

The **CPU** manages instruction execution and external I/O, while the **Co-Processor** accelerates modular arithmetic and symmetric ciphers (RSA, ECC, AES, 3DES) so cryptographic operations complete within milliseconds during a contactless tap. Storage is partitioned across three memory types:

| Memory Region | Volatility | Typical Size | Stored Contents |
| --- | --- | --- | --- |
| **ROM** (Read-Only Memory) | Non-volatile (factory-masked) | 32 KB – 512 KB | Card Operating System (COS), Java Card / MULTOS runtime, standard cryptographic libraries, and permanent hardware/chip fabrication identifiers. |
| **EEPROM / Flash** | Non-volatile (rewritable) | 4 KB – 512 KB+ | Application applets, structured user data, file system tables, cryptographic keys, PINs, retry counters, stored value balances, and transaction logs. |
| **RAM** (Random Access Memory) | Volatile (clears on power loss) | 2 KB – 32 KB | Runtime stack, active APDU communication buffers, intermediate cryptographic calculations, and temporary session keys. |

* **Memory Cards vs. Microprocessor Cards:** Basic memory cards omit the CPU, OS, and co-processor. They store data in flat sectors or blocks gated by simple fixed-logic security checks (e.g., a static password or a lightweight proprietary cipher). Modern microprocessor cards isolate data behind a hardware-enforced **Secure Element (SE)**, where external readers cannot read raw memory addresses directly—they can only submit commands to the card's OS.

---

## 2. Logical File System & Data Organization (ISO/IEC 7816-4)

Inside the non-volatile EEPROM/Flash of a standard microprocessor card, data is not stored as a flat blob. It is organized into a strict hierarchical file system accessed via **APDU (Application Protocol Data Unit)** commands (`CLA | INS | P1 | P2 | Lc | Data | Le`):

1. **Master File (MF):** The single root directory of the card (always addressed as `3F00`). It holds global card metadata, card-wide PINs, and references to all child directories.
2. **Dedicated Files (DF):** Subdirectories representing isolated applications (e.g., a payment applet, a transit purse, and a building access applet coexisting on one chip). Each DF is selected by a globally unique **Application Identifier (AID)** consisting of a Registered Application Provider Identifier (RID) and a Proprietary Application Identifier Extension (PIX).
3. **Elementary Files (EF):** The leaf nodes that hold actual byte payloads. They are divided into two classes:
* **Working EFs:** Store application-readable data formatted as **Transparent** (unstructured byte stream), **Linear Fixed/Variable** (indexed records), or **Cyclic** (ring buffer that overwrites the oldest record—commonly used for transaction logs).
* **Internal EFs:** Store security-critical assets (cryptographic keys, PINs, retry counters). These files are accessible only to the card's internal OS and can never be read out via external commands.



Complex fields inside EFs (especially in EMV and ePassports) are serialized using **BER-TLV (Basic Encoding Rules – Tag, Length, Value)** encoding, allowing readers to parse nested data objects unambiguously.

### Access Control Attributes

Every file and key carries an access control matrix enforced by the COS before executing any `READ`, `UPDATE`, or `APPEND` command:

* **`ALW` (Always):** Readable without authentication (e.g., card ATR, public AID directory).
* **`PIN` / `CHV`:** Requires successful Cardholder Verification (a PIN check against the internal PIN EF; exceeding the retry limit—typically 3 attempts—permanently locks the file).
* **`AUT` (Authenticated):** Requires a valid cryptographic session key or secure messaging (MAC + encryption) established with a trusted terminal.
* **`NEV` (Never):** Permanently blocked from external read or write (applied to private keys and master symmetric keys).

---

## 3. Identity, Cryptographic Keys & Challenge-Response

### Unique Hardware ID (UID / CSN)

* **Storage:** Burned into factory-locked ROM or One-Time Programmable (OTP) memory during silicon manufacturing.
* **Format:** A 4-byte, 7-byte, or 10-byte serial number under ISO/IEC 14443-3 (or an 8-byte Manufacture ID, **IDm**, in Sony FeliCa cards such as Octopus).
* **Security Limitation:** In basic RFID key fobs or legacy access cards, the reader simply queries this static UID and matches it against a backend whitelist. Because the UID is broadcast in plaintext during anti-collision, static-UID cards can be trivially cloned onto programmable "magic" cards. Modern smart cards mitigate tracking and cloning by issuing a **Random UID (RID)** on every tap and deferring real identification to an encrypted session.

### Cryptographic Keys & Dynamic Authentication

Modern IC cards do not store pre-generated lists of rolling passkeys. Instead, they store **master symmetric keys** (AES-128/256, 3DES) or **asymmetric key pairs** (RSA-2048, ECC P-256) inside `NEV`-protected Internal EFs and execute a real-time **challenge-response protocol**:

1. **Challenge:** The terminal transmits a fresh random number (nonce), often combined with transaction parameters (amount, currency, date, terminal country code).
2. **Internal Derivation:** The card's CPU increments its non-volatile **Application Transaction Counter (ATC)** and passes the challenge, ATC, and internal secret key to the cryptographic co-processor.
3. **Cryptogram Generation:** The co-processor computes a one-time dynamic cryptogram (e.g., an EMV **ARQC** or an AES-CMAC signature) inside RAM.
4. **Verification:** The card returns the cryptogram and ATC to the terminal or issuing bank. Because the issuer holds a matching copy of the master key (or the card's public key certificate), it independently verifies the cryptogram. Even if an attacker eavesdrops on the RF field, the captured cryptogram cannot be replayed because the nonce and ATC change on every transaction, and the master key never leaves the chip.

---

## 4. Application-Specific Data Payloads

Different card ecosystems store specialized datasets inside their Dedicated Files:

| Card Category | Core Standards | Typical Stored Data Payloads |
| --- | --- | --- |
| **EMV Payment Cards** | ISO 7816, ISO 14443, EMVCo | Primary Account Number (PAN), expiry date, Cardholder Verification Method (CVM) list, offline PIN and retry counter, Application Transaction Counter (ATC), Issuer/ICC public key certificates, and symmetric keys for generating dynamic cryptograms (ARQC/TC). |
| **Transit & Stored-Value** (e.g., Octopus, Suica, DESFire) | ISO 18092 (FeliCa), ISO 14443-4 | Stored monetary purse balance (updated via **atomic transactions** with anti-tearing rollback so pulling the card away mid-tap cannot corrupt the balance), cyclic transaction log (typically the last 10–20 taps with timestamps, station IDs, and fare amounts), concession status, and auto-reload flags. |
| **Access Control & ID Badges** (e.g., PIV, CAC, DESFire EV2/EV3) | ISO 7816, NIST SP 800-73, ISO 14443 | Employee or student ID, facility/zone clearance bitmasks and time-window rules, **X.509 PKI digital certificates** paired with non-exportable private keys for workstation login/VPN/email signing, and **Match-on-Card (MoC) biometric templates** (compact mathematical minutiae vectors compared internally so raw fingerprint data never leaves the chip). |
| **ePassports & National IDs** | ICAO Doc 9303, ISO 14443 | Machine Readable Zone (MRZ) data, high-resolution JPEG2000 facial portrait, optional iris/fingerprint templates, Document Security Object (SOD) digitally signed by the issuing country, and Active/Chip Authentication keys to prevent cloning. |

### Physical Tamper Resistance

To prevent attackers from extracting EEPROM contents via hardware probing, certified Secure Element chips (typically evaluated to **Common Criteria EAL5+ / EAL6+**) incorporate physical defenses directly into the silicon:

* **Active Shield Mesh:** A microscopic conductive grid layered over the chip surface; cutting or micro-probing breaks the circuit and triggers immediate memory zeroization.
* **Environmental Sensors:** Voltage, clock-frequency, light, and temperature detectors halt execution if an attacker attempts glitching or fault-injection attacks.
* **Side-Channel Countermeasures:** Randomized instruction timing and power-consumption masking defend against Differential Power Analysis (DPA) aimed at recovering keys from electromagnetic emissions.

A contactless EMV payment tap runs over **ISO/IEC 14443-4** (the RF transport layer) carrying **ISO/IEC 7816-4 APDU** frames. After the reader powers the chip and completes RF anti-collision, the entire payment exchange typically finishes in **150–300 milliseconds** across four core APDU round-trips.

---

## APDU Frame Structure

Every message follows a strict byte layout:

* **Command APDU (Terminal → Card):** `CLA | INS | P1 | P2 | [Lc] | [Data] | [Le]`
* `CLA` (Class), `INS` (Instruction), `P1`/`P2` (Parameters), `Lc` (Command Data Length), `Le` (Expected Response Length; `00` means "up to 256 bytes").


* **Response APDU (Card → Terminal):** `[Data] | SW1 | SW2`
* `SW1 SW2` is the 2-byte status word. **`90 00`** indicates success.



---

## Step 1: Select PPSE (Discover Payment Apps)

The terminal asks the card which contactless payment applications it holds by selecting the **Proximity Payment System Environment** (`2PAY.SYS.DDF01`).

**Command APDU:**

```text
00 A4 04 00 0E 32 50 41 59 2E 53 59 53 2E 44 44 46 30 31 00

```

| Bytes | Field | Meaning |
| --- | --- | --- |
| `00` | `CLA` | Standard ISO/IEC 7816 command |
| `A4` | `INS` | `SELECT` file or application |
| `04 00` | `P1 P2` | Select by DF (Dedicated File) name, first occurrence |
| `0E` | `Lc` | 14 bytes of data follow |
| `32 50 ... 31` | `Data` | ASCII for `"2PAY.SYS.DDF01"` |
| `00` | `Le` | Return up to 256 bytes |

**Response APDU (BER-TLV encoded):**

```text
6F 23
   84 0E 32 50 41 59 2E 53 59 53 2E 44 44 46 30 31
   A5 11
      BF 0C 0E
         61 0C
            4F 07 A0 00 00 00 03 10 10
            87 01 01
90 00

```

* **`4F 07 A0 00 00 00 03 10 10`**: The card advertises a 7-byte **AID** (`A0000000031010`, Visa Credit/Debit).
* **`87 01 01`**: Application Priority Indicator = `1` (highest priority).
* **`90 00`**: Success.

---

## Step 2: Select the Payment Application (AID)

The terminal selects the Visa application DF returned in Step 1.

**Command APDU:**

```text
00 A4 04 00 07 A0 00 00 00 03 10 10 00

```

* `07` (`Lc`): 7 bytes follow (`A0 00 00 00 03 10 10`).

**Response APDU (abbreviated):**

```text
6F [Len]
   84 07 A0 00 00 00 03 10 10
   A5 [Len]
      50 0B 56 49 53 41 20 43 52 45 44 49 54
      9F 38 0C 9F 66 04 9F 02 06 5F 2A 02 9F 37 04
90 00

```

* **`50 0B ...`**: Application Label (`"VISA CREDIT"`).
* **`9F 38 0C ...`** (**PDOL** — Processing Options Data Object List): The card tells the terminal *exactly* which transaction inputs it requires in the next command, without tags—just concatenated values:
* `9F 66 04` → Terminal Transaction Qualifiers (4 bytes)
* `9F 02 06` → Authorized Amount (6 bytes)
* `5F 2A 02` → Transaction Currency Code (2 bytes)
* `9F 37 04` → Unpredictable Number / Random Challenge (4 bytes)



---

## Step 3: Get Processing Options (GPO) — Challenge & Cryptogram

The terminal packs the requested 16 bytes of PDOL values into Tag `83` and sends them to the card. In modern contactless EMV (such as Visa qVSDC), the card's cryptographic co-processor **immediately computes the dynamic cryptogram** during this step.

**Command APDU:**

```text
80 A8 00 00 12 83 10 36 00 40 00 00 00 00 00 12 50 08 40 1A 2B 3C 4D 00

```

| Bytes | Field | Meaning |
| --- | --- | --- |
| `80 A8 00 00` | Header | EMV proprietary `GET PROCESSING OPTIONS` |
| `12` | `Lc` | 18 bytes of command data |
| `83 10` | Tag + Len | Command Template containing 16 bytes of PDOL data |
| `36 00 40 00` | TTQ | Terminal capabilities (contactless, online-capable) |
| `00 00 00 00 12 50` | Amount | **$12.50** (BCD-encoded) |
| `08 40` | Currency | **USD** (ISO 4217 numeric code `840`) |
| `1A 2B 3C 4D` | Nonce | **Unpredictable Number** (fresh random challenge) |
| `00` | `Le` | Return up to 256 bytes |

**Response APDU (Format 2, Tag `77`):**

```text
77 [Len]
   82 02 20 00
   94 04 08 01 01 00
   9F 36 02 00 4A
   9F 27 01 80
   9F 26 08 7E 91 A4 0C 55 B2 19 F0
90 00

```

* **`94 04 08 01 01 00`** (**AFL** — Application File Locator): Tells the terminal to read **SFI 1, Record 1** next (`08` shifted right 3 bits = SFI `1`; start record `01`, end record `01`).
* **`9F 36 02 00 4A`** (**ATC**): Application Transaction Counter incremented to `0x004A` (transaction #74).
* **`9F 27 01 80`** (**CID**): Cryptogram Information Data = `0x80` (**ARQC** — Authorization Request Cryptogram, meaning "send online to issuer").
* **`9F 26 08 7E 91 A4 0C 55 B2 19 F0`**: The 8-byte **one-time dynamic cryptogram**, computed inside the Secure Element using the card's non-exportable master key, the ATC (`00 4A`), the amount (`12 50`), and the terminal's nonce (`1A 2B 3C 4D`).

---

## Step 4: Read Record (Fetch Cardholder Data)

Following the AFL from Step 3, the terminal reads Elementary File SFI 1, Record 1 to retrieve the account number and expiration date.

**Command APDU:**

```text
00 B2 01 0C 00

```

| Bytes | Field | Meaning |
| --- | --- | --- |
| `00 B2` | `CLA INS` | `READ RECORD` |
| `01` | `P1` | Record number `1` |
| `0C` | `P2` | SFI `1` (`00001` shifted left 3 bits = `0x08`) + mode `0x04` (read record in `P1`) = `0x0C` |
| `00` | `Le` | Return up to 256 bytes |

**Response APDU:**

```text
70 [Len]
   57 13 41 11 11 11 11 11 11 11 D2 81 22 01 00 00 00 00 00 00 0F
   5F 20 0A 4A 4F 48 4E 20 53 4D 49 54 48
90 00

```

* **`57 13 ...`**: Track 2 Equivalent Data containing the PAN (`4111...1111`), separator `D`, expiry (`2812` = Dec 2028), and service code (`201`).
* **`5F 20 0A ...`**: Cardholder Name (`"JOHN SMITH"`).
* **`90 00`**: Success.

---

## Transaction Completion

Once `90 00` is received for the final `READ RECORD`, the terminal beeps and powers down the RF field—the user can pull the card away. The terminal bundles the **PAN**, **ATC** (`00 4A`), **Unpredictable Number** (`1A 2B 3C 4D`), **Amount** (`12 50`), and **ARQC** (`7E 91 A4 0C 55 B2 19 F0`) into an ISO 8583 message and sends it to the issuing bank. The bank's Hardware Security Module (HSM) independently recomputes the ARQC using its copy of the card's master key; if the 8 bytes match, the transaction is approved.

While an **EMV contactless tap** is essentially a *read-only* challenge-response (the card only increments its internal counter and lets the bank update the balance online), a **stored-value transit card** (like Hong Kong's **Octopus/FeliCa** or **MIFARE DESFire**) must perform a *read-write* balance deduction completely offline in under 150 milliseconds—while guaranteeing that yanking the card away mid-tap cannot corrupt the purse.

---

## Core Architectural Differences

| Feature | EMV Contactless (Visa/Mastercard) | Stored-Value Transit (DESFire / FeliCa) |
| --- | --- | --- |
| **Balance Location** | Remote bank ledger (online) | Stored directly in the card's EEPROM (offline) |
| **Authentication** | **Unilateral** (Card proves itself to bank via ARQC) | **Mutual** (Card and gate's **SAM**—Secure Access Module—authenticate each other) |
| **EEPROM Mutation** | Minimal (increments 2-byte ATC) | Heavy (decrements purse value + appends cyclic trip log) |
| **Anti-Tearing** | Not critical (aborted tap just fails online) | **Mission-critical** (requires atomic two-phase commit) |
| **RF Bitrate** | 106 kbps (ISO 14443-4) | 212 / 424 kbps (FeliCa) or up to 848 kbps (DESFire) |

---

## Byte-Level Walkthrough: MIFARE DESFire (ISO 7816-4 Wrapped)

DESFire uses the same ISO 7816-4 APDU envelope as EMV (`CLA=90`, `P1=00`, `P2=00`), with status word **`91 00`** indicating success and **`91 AF`** indicating "Additional Frame" (multi-step exchange).

### Step 1: Select Transit Application

The gate selects the transit agency's 3-byte Application ID (e.g., `01 02 03`).

```text
Command:  90 5A 00 00 03 01 02 03 00
Response: 91 00

```

### Step 2: Mutual Authentication (3-Pass AES-128)

Unlike EMV, the card refuses to modify its balance until the gate's hardware SAM proves it possesses the secret Debit Key (`KeyNo = 01`).

1. **Gate initiates auth (`INS = 71`, `AuthenticateEV2First`):**
```text
Command:  90 71 00 00 02 01 00 00
Response: [16-byte Encrypted RndB] 91 AF

```


2. **Gate decrypts `RndB`, rotates it, generates its own `RndA`, and sends both encrypted:**
```text
Command:  90 AF 00 00 20 [32-byte Enc(RndA || RndB')] 00
Response: [32-byte Enc(TI || RndA' || Caps)] 91 00

```



Both sides now derive temporary **AES Session Keys** (`SesAuthENC` and `SesAuthMAC`) and a 4-byte **Transaction Identifier (`TI`)**. Every subsequent command is protected by an 8-byte **AES-CMAC** so an attacker cannot tamper with the fare amount in mid-air.

### Step 3: Stage the Balance Deduction (`Debit`, `INS = DC`)

The gate deducts **$5.00** (`500` cents = `0x000001F4`, encoded little-endian as `F4 01 00 00`) from Purse File `01`.

```text
Command:  90 DC 00 00 0D 01 F4 01 00 00 [8-byte AES-CMAC] 00
Response: [8-byte Response CMAC] 91 00

```

* **`01`**: Target Value File ID (the monetary purse).
* **`F4 01 00 00`**: Amount to deduct (`500` in 32-bit little-endian).
* **Crucial detail:** The card verifies the CMAC and checks that the balance is sufficient, **but it does not overwrite the active balance yet.** It writes the new balance into a hidden **shadow buffer** in EEPROM.

### Step 4: Stage the Trip Log (`WriteRecord`, `INS = 3B`)

The gate appends a 16-byte record (station ID, timestamp, fare) to Cyclic Record File `02`. Like `Debit`, this is staged in the shadow buffer rather than committed immediately.

```text
Command:  90 3B 00 00 1F 02 00 00 00 10 00 00 [16-byte Enc(LogData)] [8-byte CMAC] 00
Response: [8-byte Response CMAC] 91 00

```

### Step 5: Atomic Commit (`CommitTransaction`, `INS = C7`)

The gate sends a single command to finalize both the balance deduction and the trip log simultaneously.

```text
Command:  90 C7 00 00 08 [8-byte AES-CMAC] 00
Response: [8-byte Response CMAC] 91 00

```

---

## How FeliCa (Octopus / Suica) Does It Faster

FeliCa bypasses ISO 7816 APDUs entirely, using raw **ISO/IEC 18092** frames (`[Len] [CmdCode] [8-byte IDm] [Payload]`) at 212 or 424 kbps:

1. **`Polling (0x00)`**: Discovers the card's 8-byte `IDm` in under 5 ms.
2. **`Auth1 (0x10)` / `Auth2 (0x12)`**: 3-pass mutual authentication with the gate's SAM.
3. **`Read (0x06)` / `Write (0x08)`**: FeliCa's `Write` command accepts a **list of Service Codes** in a single RF frame—allowing the gate to decrement the **Purse Service** and append to the **Cyclic History Service** in one atomic round-trip, shaving total tap time down to ~100 ms.

---

## Anti-Tearing: What Happens If You Yank the Card Away?

Because contactless cards are powered solely by the reader's RF field, pulling the card away mid-write kills power instantly. If the chip were overwriting the balance in-place, a power loss halfway through erasing an EEPROM page would leave a corrupted value (e.g., `0xFFFF` or `$0.00`).

Both DESFire and FeliCa prevent this using **Shadow Paging + Atomic State Flipping**:

1. **Before `CommitTransaction` (Power lost during Step 3 or 4):** The active balance and active log pointer are untouched. On the next tap, the card's OS sees an uncommitted shadow buffer, discards it, and the rider's balance remains intact.
2. **During `CommitTransaction` (Step 5):** All new data is already sitting safely in the shadow EEPROM page. The commit only needs to flip a **single atomic validity flag/pointer** (and verify a hardware checksum).
* If power dies *before* the flag flips: the old page stays active (transaction rolled back).
* If power dies *after* the flag flips: the new page is active (transaction succeeded, even if the gate never heard the final `91 00`—which is why transit gates check the card's last trip log if a rider taps again immediately).
