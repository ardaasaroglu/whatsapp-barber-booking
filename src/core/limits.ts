import type { OutboundMessage } from "./bot";

/** WhatsApp Cloud API limits for interactive messages (Meta docs, Nov 2026). */
export const WA_LIMITS = {
  textBody: 4096,
  listBody: 4096,
  buttonBody: 1024,
  header: 60,
  footer: 60,
  listButton: 20,
  sections: 10,
  sectionTitle: 24,
  rows: 10,
  rowTitle: 24,
  rowDescription: 72,
  rowId: 200,
  buttons: 3,
  buttonTitle: 20,
  buttonId: 256,
} as const;

/** Length in characters as a person sees them (emoji count once per code point). */
export function charLength(text: string): number {
  return Array.from(text).length;
}

export function clamp(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length <= max ? text : `${chars.slice(0, max - 1).join("")}…`;
}

/** Every way a message breaks Meta's limits. Empty means it is safe to send. */
export function limitProblems(message: OutboundMessage): string[] {
  const problems: string[] = [];
  const check = (label: string, value: string, max: number) => {
    if (charLength(value) > max) problems.push(`${label} is ${charLength(value)} chars, max ${max}: "${value}"`);
  };
  if (message.type === "text") check("text body", message.body, WA_LIMITS.textBody);
  if (message.type === "buttons") {
    check("button body", message.body, WA_LIMITS.buttonBody);
    if (message.footer) check("footer", message.footer, WA_LIMITS.footer);
    if (message.buttons.length > WA_LIMITS.buttons) problems.push(`${message.buttons.length} buttons, max ${WA_LIMITS.buttons}`);
    const titles = new Set<string>();
    for (const b of message.buttons) {
      check("button title", b.title, WA_LIMITS.buttonTitle);
      check("button id", b.id, WA_LIMITS.buttonId);
      if (titles.has(b.title)) problems.push(`duplicate button title "${b.title}"`);
      titles.add(b.title);
    }
  }
  if (message.type === "list") {
    check("list body", message.body, WA_LIMITS.listBody);
    if (message.footer) check("footer", message.footer, WA_LIMITS.footer);
    check("list button", message.button, WA_LIMITS.listButton);
    if (message.sections.length > WA_LIMITS.sections) problems.push(`${message.sections.length} sections, max ${WA_LIMITS.sections}`);
    const rows = message.sections.flatMap((s) => s.rows);
    if (rows.length > WA_LIMITS.rows) problems.push(`${rows.length} rows, max ${WA_LIMITS.rows}`);
    if (rows.length === 0) problems.push("list has no rows");
    for (const s of message.sections) check("section title", s.title, WA_LIMITS.sectionTitle);
    for (const r of rows) {
      check("row title", r.title, WA_LIMITS.rowTitle);
      check("row id", r.id, WA_LIMITS.rowId);
      if (r.description) check("row description", r.description, WA_LIMITS.rowDescription);
    }
  }
  return problems;
}
