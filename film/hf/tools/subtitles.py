"""Writes film/subtitles.srt from the script. `AT` is when each phrase starts inside its recording, in seconds, heard and noted by hand."""
import json, pathlib, wave

FILM = pathlib.Path(__file__).resolve().parents[1]
plan = {n: s for n, s, _ in json.loads((FILM / "assets/plan.js").read_text().removeprefix("export default ").rstrip(";\n"))}
AT = {
    "hook": [(0, "This is eighty-five seconds of waiting,"), (2.43, "for a click that nobody needed."), (4.56, "I only found it because two websites\nshared one Sentry trace.")],
    "letter": [(0, "It starts with a school letter."), (1.88, "A parent in Kenya asks Karo Desk: is it real?"), (4.44, "And if they click Allow,"), (6.75, "its agent asks the school's own agent,"), (9.16, "from the school's own website.")],
    "trace": [(0, "Two websites, two agents, one browser tab,\nand the parent's own AI key."), (5.31, "I put all of it into one trace.")],
    "missing": [(0, "Then I sent twelve real messages."), (2.5, "Nine were answered."), (3.88, "Three hung."), (4.89, "And those three were missing\nfrom my list of finished chats,"), (7.71, "because a span is only sent when it ends.")],
    "hang": [(0, "So I made the tracing close any chat\nthat never answers,"), (3.24, "and slowed the school's page down on purpose."), (6.29, "Now the trace told me everything."), (8.60, "Ten seconds, waiting for a hidden page."), (11.59, "Then eighty-five seconds, waiting for the parent\nto open a window that nobody needed.")],
    "promise": [(0, "Second bug."), (1.02, "The card promised about\ntwo hundred and fifty tokens."), (4.34, "The school's agent spent\nmore than twelve thousand."), (7.10, "On the parent's key.")],
    "mask": [(0, "Third bug."), (0.91, "My own privacy mask turned up\nin the school's reply."), (4.39, "So a model had written out an account number,\nagainst its own rules."), (8.49, "One sentence in my instructions had asked for it.")],
    "fixes": [(0, "The fixes."), (1.06, "Reading the school's list of tools\nnever needs a click."), (4.40, "The card states a limit,\nand the runtime keeps it."), (7.48, "And Karo Desk is told to ask one thing:"), (9.80, "is this letter real?")],
    "after": [(0, "Twelve messages again."), (1.67, "Twelve answers."), (3.05, "The school's agent spends half the tokens."), (5.5, "No account numbers."), (6.92, "It is not faster, and the post says so.")],
    "end": [(0, "With the same slow page as before,"), (2.27, "the parent now gets an answer in thirty seconds."), (5.27, "One trace,"), (6.24, "two websites,"), (7.21, "and three bugs I could not see without it.")],
}
said = dict(json.loads((FILM / "script.json").read_text(encoding="utf-8")))
clock = lambda s: f"{int(s // 3600):02d}:{int(s // 60 % 60):02d}:{int(s % 60):02d},{int(round(s % 1 * 1000)) % 1000:03d}"
out, n = [], 0
for name, start in plan.items():
    words = lambda t: "".join(c for c in t.lower() if c.isalnum())
    assert words("".join(p for _, p in AT[name])) == words(said[name]), f"{name}: the subtitles are not what is said"
    with wave.open(str(FILM / f"voice/{name}.wav")) as w: long = w.getnframes() / w.getframerate()
    for i, (at, text) in enumerate(AT[name]):
        to = AT[name][i + 1][0] - 0.04 if i + 1 < len(AT[name]) else long + 0.25
        n += 1; out.append(f"{n}\n{clock(start + 0.35 + at)} --> {clock(start + 0.35 + to)}\n{text}\n")
(FILM / "subtitles.srt").write_text("\n".join(out), encoding="utf-8"); print(n, "subtitles, the last ends at", out[-1].split("\n")[1])
