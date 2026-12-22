// Looks for the things that must never be in a recorded envelope. The masks themselves are in
// tracing/redact.js. These patterns are written apart from them, and a little wider, so that a
// gap in a mask is found here and not repeated.
const KINDS = {
  "admission number": /(?<![\w/])[A-Z]{2,5}\/[A-Z0-9]{1,4}\/\d{2}\/\d{3,5}(?!\w)/gi,
  "letter code": /(?<!\w)TR-?(?=[A-Z]*\d)[A-Z0-9]{4}(?!\w)/gi,
  // Not the middle of a request ID, which is also groups of four with dashes.
  "account number": /(?<![\w.-])\d{4}[ -]?\d{4}[ -]?\d{4}(?![\w.-])/g,
  "phone number": /(?<![\w.])(?:\+?254|0)[ -]?[17]\d{2}[ -]?\d{3}[ -]?\d{3}(?!\w)/g,
  "PIN": /\b(?:PIN|password|passcode)\b\D{0,12}\d{4,}/gi,
  "API key": /\bsk-(?:ant|proj)-\w+/g,
};

/** Every private thing in one envelope's text: [{ kind, text, at }]. */
export function privateIn(envelope) {
  // Messages are JSON inside JSON, so a new line is \n, or \\n. Read it as a space.
  const plain = envelope.replace(/\\+[nrt]/g, " ").replaceAll("\\", "");
  return Object.entries(KINDS).flatMap(([kind, pattern]) => [...plain.matchAll(pattern)].map((m) => ({ kind, text: m[0], at: m.index })));
}
