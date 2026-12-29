import { CommandCatalogEntry, CommandCatalogEntrySchema } from './schemas.js';

function stripBackticks(s: string): string {
  const trimmed = s.trim();
  if (trimmed.startsWith('`') && trimmed.endsWith('`') && trimmed.length >= 2) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/**
 * Parses output from `proxmark3 -m` (leading-pipe Markdown with backticks)
 * or `proxmark3 -t` (plain pipe table) into a structured list of every Iceman command.
 */
export function parseMarkdownCommandCatalog(markdown: string): CommandCatalogEntry[] {
  const entries: CommandCatalogEntry[] = [];
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let currentSubcategory = 'general';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const heading = line.match(/^#{2,4}\s+(.+)$/);
    if (heading) {
      currentSubcategory = heading[1].trim();
      continue;
    }

    if (!line.includes('|')) continue;

    // Strip optional leading/trailing pipe from `proxmark3 -m` rows
    const trimmedPipes = line.replace(/^\|/, '').replace(/\|$/, '');
    const parts = trimmedPipes.split('|').map((p) => p.trim());
    if (parts.length < 3) continue;

    const cmd = stripBackticks(parts[0]);
    const offlineFlag = parts[1];
    const desc = stripBackticks(parts.slice(2).join(' | '));

    if (!cmd || cmd === 'command' || /^-+$/.test(cmd)) continue;
    if (offlineFlag !== 'Y' && offlineFlag !== 'N') continue;

    const firstToken = cmd.split(/\s+/)[0] || 'general';
    const category =
      [
        'hw',
        'hf',
        'lf',
        'emv',
        'nfc',
        'smart',
        'data',
        'trace',
        'analyse',
        'mad',
        'piv',
        'wiegand',
        'script',
        'reveng',
        'prefs',
        'mem',
        'mqtt',
      ].includes(firstToken)
        ? firstToken
        : 'general';

    entries.push(
      CommandCatalogEntrySchema.parse({
        command: cmd,
        category,
        subcategory: currentSubcategory,
        offline: offlineFlag === 'Y',
        description: desc,
      })
    );
  }

  return entries;
}
