import { z } from 'zod';

export const SerialPortInfoSchema = z.object({
  path: z.string(),
  vendorName: z.string().optional(),
  productName: z.string().optional(),
  serialNumber: z.string().optional(),
  vendorId: z.string().optional(),
  productId: z.string().optional(),
  isProxmark3: z.boolean(),
});
export type SerialPortInfo = z.infer<typeof SerialPortInfoSchema>;

export const FirmwareBuildInfoSchema = z.object({
  firmwareDir: z.string().nullable(),
  hasBootrom: z.boolean(),
  hasFullimage: z.boolean(),
  detectedPlatform: z.enum(['PM3GENERIC', 'PM3RDV4', 'PM5', 'UNKNOWN']),
  clientVersion: z.string().optional(),
  warning: z.string().optional(),
});
export type FirmwareBuildInfo = z.infer<typeof FirmwareBuildInfoSchema>;

export const MockCardProfileSchema = z.enum([
  'mifare_classic_1k',
  'mifare_desfire_ev2',
  'emv_visa',
  'felica_suica',
  'mifare_ultralight',
  'lf_em410x',
  'lf_hid_prox',
  'lf_t5577',
  'no_card',
]);
export type MockCardProfile = z.infer<typeof MockCardProfileSchema>;

export const PollModeSchema = z.enum(['hf', 'lf', 'dual']);
export type PollMode = z.infer<typeof PollModeSchema>;

export const BridgeStatusSchema = z.object({
  mode: z.enum(['hardware', 'mock']),
  connected: z.boolean(),
  port: z.string().nullable(),
  busy: z.boolean(),
  currentCommand: z.string().nullable(),
  activeMockCard: MockCardProfileSchema,
  polling: z.object({
    active: z.boolean(),
    mode: PollModeSchema,
    intervalMs: z.number(),
  }),
  firmwareBuild: FirmwareBuildInfoSchema,
});
export type BridgeStatus = z.infer<typeof BridgeStatusSchema>;

export const CardFamilySchema = z.enum([
  'ISO14443A',
  'ISO14443B',
  'ISO15693',
  'FELICA',
  'MIFARE_CLASSIC',
  'MIFARE_ULTRALIGHT',
  'MIFARE_DESFIRE',
  'EMV',
  'ICLASS',
  'LEGIC',
  'EM410X',
  'HID_PROX',
  'INDALA',
  'AWID',
  'T55XX',
  'HITAG',
  'FDX_B',
  'UNKNOWN',
]);
export type CardFamily = z.infer<typeof CardFamilySchema>;

export const EmvAidSchema = z.object({
  aid: z.string(),
  label: z.string().optional(),
  priority: z.string().optional(),
});

export const CardResultSchema = z.object({
  status: z.enum(['detected', 'no_card', 'error']),
  frequency: z.enum(['HF', 'LF', 'UNKNOWN']),
  family: CardFamilySchema,
  cardName: z.string(),
  uid: z.string().optional(),
  atqa: z.string().optional(),
  sak: z.string().optional(),
  ats: z.string().optional(),
  prng: z.string().optional(),
  magicType: z.string().optional(),
  felica: z
    .object({
      idm: z.string().optional(),
      pmm: z.string().optional(),
      systemCode: z.string().optional(),
    })
    .optional(),
  emv: z
    .object({
      aids: z.array(EmvAidSchema).default([]),
      pan: z.string().optional(),
      expiry: z.string().optional(),
      cardholderName: z.string().optional(),
      applicationLabel: z.string().optional(),
    })
    .optional(),
  desfire: z
    .object({
      chipVersion: z.string().optional(),
      freeMemory: z.string().optional(),
      appIds: z.array(z.string()).default([]),
    })
    .optional(),
  lf: z
    .object({
      chipset: z.string().optional(),
      cardId: z.string().optional(),
      facilityCode: z.string().optional(),
      cardNumber: z.string().optional(),
      bitLength: z.number().optional(),
      format: z.string().optional(),
      modulation: z.string().optional(),
      rawHex: z.string().optional(),
    })
    .optional(),
  hints: z.array(z.string()).default([]),
  command: z.string(),
  rawOutput: z.string(),
  timestamp: z.string(),
});
export type CardResult = z.infer<typeof CardResultSchema>;

export const HwVersionSchema = z.object({
  clientVersion: z.string().optional(),
  bootromVersion: z.string().optional(),
  osVersion: z.string().optional(),
  platform: z.enum(['PM3GENERIC', 'PM3RDV4', 'PM5', 'UNKNOWN']),
  versionMatch: z.boolean().nullable(),
  mcu: z.string().optional(),
  flashSizeKb: z.number().optional(),
  rawOutput: z.string(),
});
export type HwVersion = z.infer<typeof HwVersionSchema>;

export const HwTuneSchema = z.object({
  lf125VoltageMv: z.number().nullable(),
  lf134VoltageMv: z.number().nullable(),
  lfPeakVoltageMv: z.number().nullable(),
  lfPeakFreqKhz: z.number().nullable(),
  hfVoltageMv: z.number().nullable(),
  lfAntennaOk: z.boolean().nullable(),
  hfAntennaOk: z.boolean().nullable(),
  timestamp: z.string(),
  rawOutput: z.string(),
});
export type HwTune = z.infer<typeof HwTuneSchema>;

export const TraceFrameSchema = z.object({
  index: z.number(),
  start: z.number(),
  end: z.number(),
  src: z.enum(['Rdr', 'Tag', 'Unknown']),
  dataHex: z.string(),
  crcOk: z.boolean().nullable(),
  annotation: z.string(),
});
export type TraceFrame = z.infer<typeof TraceFrameSchema>;

export const WaveformDataSchema = z.object({
  samples: z.array(z.number()),
  min: z.number(),
  max: z.number(),
  source: z.string(),
  timestamp: z.string(),
});
export type WaveformData = z.infer<typeof WaveformDataSchema>;

export const ApduResponseSchema = z.object({
  requestHex: z.string(),
  responseHex: z.string(),
  dataHex: z.string(),
  sw1: z.string(),
  sw2: z.string(),
  statusHex: z.string(),
  statusMeaning: z.string(),
  rawOutput: z.string(),
});
export type ApduResponse = z.infer<typeof ApduResponseSchema>;

export const CommandCatalogEntrySchema = z.object({
  command: z.string(),
  category: z.string(),
  subcategory: z.string(),
  offline: z.boolean(),
  description: z.string(),
});
export type CommandCatalogEntry = z.infer<typeof CommandCatalogEntrySchema>;

export const WorkspaceFileSchema = z.object({
  name: z.string(),
  kind: z.enum(['dump', 'key']),
  size: z.number(),
  mtime: z.string(),
  ext: z.string(),
});
export type WorkspaceFile = z.infer<typeof WorkspaceFileSchema>;

export const ScanHistoryItemSchema = z.object({
  id: z.string(),
  timestamp: z.string(),
  card: CardResultSchema,
  note: z.string().default(''),
});
export type ScanHistoryItem = z.infer<typeof ScanHistoryItemSchema>;

// Client -> Bridge WebSocket messages
export const ClientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('run_command'),
    id: z.string(),
    command: z.string().min(1),
    timeoutMs: z.number().int().positive().max(300000).optional(),
    parseAs: z
      .enum(['auto', 'card', 'hw_version', 'hw_tune', 'trace', 'waveform', 'apdu', 'none'])
      .optional(),
    requestMeta: z.record(z.string(), z.string()).optional(),
  }),
  z.object({
    type: z.literal('abort'),
  }),
  z.object({
    type: z.literal('connect'),
    mode: z.enum(['hardware', 'mock']),
    port: z.string().optional(),
  }),
  z.object({
    type: z.literal('disconnect'),
  }),
  z.object({
    type: z.literal('set_mock_card'),
    profile: MockCardProfileSchema,
  }),
  z.object({
    type: z.literal('set_polling'),
    active: z.boolean(),
    mode: PollModeSchema.optional(),
    intervalMs: z.number().int().min(500).max(10000).optional(),
  }),
  z.object({
    type: z.literal('refresh_ports'),
  }),
  z.object({
    type: z.literal('flash_firmware'),
    id: z.string(),
    target: z.enum(['bootrom', 'fullimage', 'all']),
    port: z.string().optional(),
    force: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('terminal_input'),
    data: z.string(),
  }),
]);
export type ClientMessage = z.infer<typeof ClientMessageSchema>;

// Bridge -> Client WebSocket messages
export const ServerMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('status'),
    status: BridgeStatusSchema,
  }),
  z.object({
    type: z.literal('ports'),
    ports: z.array(SerialPortInfoSchema),
  }),
  z.object({
    type: z.literal('command_started'),
    id: z.string(),
    command: z.string(),
  }),
  z.object({
    type: z.literal('output_chunk'),
    id: z.string().nullable(),
    chunk: z.string(),
    stream: z.enum(['stdout', 'stderr', 'system']),
  }),
  z.object({
    type: z.literal('command_result'),
    id: z.string(),
    command: z.string(),
    ok: z.boolean(),
    durationMs: z.number(),
    rawOutput: z.string(),
    cleanOutput: z.string(),
    error: z.string().optional(),
    card: CardResultSchema.optional(),
    hwVersion: HwVersionSchema.optional(),
    hwTune: HwTuneSchema.optional(),
    trace: z.array(TraceFrameSchema).optional(),
    waveform: WaveformDataSchema.optional(),
    apdu: ApduResponseSchema.optional(),
  }),
  z.object({
    type: z.literal('history_added'),
    item: ScanHistoryItemSchema,
  }),
  z.object({
    type: z.literal('error'),
    message: z.string(),
  }),
]);
export type ServerMessage = z.infer<typeof ServerMessageSchema>;
