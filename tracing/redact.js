// What may leave this browser inside a span. The two sites pass a child's admission number,
// the letter check code and the school's bank account as private context that no model reads.
// Prompts and replies are recorded so the trace can be read, but anything that looks like one
// of those, a phone number or a PIN is masked first, in case a visitor typed one in the chat.
const RULES = [
  [/\b[A-Z]{2,5}\/[A-Z0-9]{1,4}\/\d{2}\/\d{3,5}\b/g, "[admission number]"],
  [/\bTR-[A-Z0-9]{4}\b/g, "[letter code]"],
  [/(?:\+254|\b0)[17]\d{2}[ -]?\d{3}[ -]?\d{3}\b/g, "[phone]"],
  [/\b\d{4}[ -]\d{4}[ -]\d{4}\b/g, "[account]"],
  [/\b\d{10,16}\b/g, "[number]"],
  [/(\b(?:PIN|password|passcode)\b\D{0,12})\S+/gi, "$1[secret]"],
];

export function redact(value) {
  let text = typeof value === "string" ? value : JSON.stringify(value ?? "");
  for (const [pattern, mask] of RULES) text = text.replace(pattern, mask);
  return text;
}
