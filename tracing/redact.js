// What may leave this browser inside a span. The two sites pass a child's admission number,
// the letter check code and the school's bank account as private context that no model reads.
// Prompts and replies are recorded so the trace can be read, but anything that looks like one
// of those, a phone number or a PIN is masked first, in case a visitor typed one in the chat.
//
// People type a code in small letters, or leave out its dash, so the rules allow for that.
// Each rule starts at the start of a word. In text that is already JSON a new line is written \n,
// and that n must not count as part of the word after it.
const RULES = [
  [/(^|\W|\\[nrt])[A-Z]{2,5}\/[A-Z0-9]{1,4}\/\d{2}\/\d{3,5}\b/gi, "$1[admission number]"],
  [/(^|\W|\\[nrt])TR(?:-|(?=[A-Z]{0,3}\d))[A-Z0-9]{4}\b/gi, "$1[letter code]"],
  [/((?=\+)|^|\W|\\[nrt])(?:\+?254[ -]?|0)[17]\d{2}[ -]?\d{3}[ -]?\d{3}\b/g, "$1[phone]"],
  [/(^|\W|\\[nrt])\d{4}[ -]\d{4}[ -]\d{4}\b/g, "$1[account]"],
  [/(^|\W|\\[nrt])\d{10,16}\b/g, "$1[number]"],
  [/((?:^|\W|\\[nrt])(?:PIN|password|passcode)\b\D{0,12})\S+/gi, "$1[secret]"],
];

export function redact(value) {
  let text = typeof value === "string" ? value : JSON.stringify(value ?? "");
  for (const [pattern, mask] of RULES) text = text.replace(pattern, mask);
  return text;
}
