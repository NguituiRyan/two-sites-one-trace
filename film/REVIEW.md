# Review of the film

Each round had a new critic: a separate AI agent that had not worked on the film. It saw 42 to 45 still frames, the script and the subtitles. It did not see moving pictures or hear the sound, so motion is judged from stills and sound isn't scored.

## Round 1, 22 December 2026

| Hook | Composition | 3D and light | Motion (from stills) | Type | Sound off | With narration |
| --- | --- | --- | --- | --- | --- | --- |
| 6 | 5 | 6 | 7 | 6 | 5 | 8 |

| What the critic found | What changed |
| --- | --- |
| Hook: the "85 s" leaves the picture after two seconds, and its front is in shade | The number travels along its bar with the camera and stops beside the parent. The key light comes round to its front |
| Hook: "85 s" stands on a bar that ends near 100 s, so the number looks wrong | A measuring line on the paper marks where the wait starts and ends |
| Letter: dark blue words on a dark blue plank | The words are red, larger and further forward. The camera is further back |
| Trace: nothing points at the second website | A pencil bracket marks the school's rows in the real screenshot, with a caption |
| Missing and after: small bars on a lot of empty paper | The camera is closer |
| "No chat above them" does not match the page, which has rows named "chat" | "Six finished steps. The chat itself never arrived." |
| Hang: the caption says 12 seconds and the voice says ten | "The page is delayed by 12 s. The app gave up at 10." |
| Hang: Sentry's "1.43m" reads as 1 minute 43 | "1.43 min: about 85 s". The scene is half a second longer, so there is time to read it |
| Fixes: the slow page looks like a step backwards | "The page still takes 18.9 s. Nobody has to click." |
| Fixes: "the most any chat needed: 9,601" contradicts the 12,686 shown earlier | It now starts with "After the fix" |
| After: the two stacks have no names | They stand on "before" and "after" |
| End: the longer bar leaves the frame, and the ruler has no numbers | Both bars fit, with "100 s" beside "30 s" and a numbered ruler |
| With the sound off, the three bugs are never counted | "Bug 1", "Bug 2" and "Bug 3" are on screen |

## Round 2, 22 December 2026

| Hook | Composition | 3D and light | Motion (from stills) | Type | Sound off | With narration |
| --- | --- | --- | --- | --- | --- | --- |
| 6.5 | 5 | 6.5 | 6 | 5 | 4 | 7.5 |

A stricter critic than the first. After it, the crowded and cut-off frames were laid out again, the Sentry pages zoom in on the rows that matter, the numbers on the discs were made larger, and two captions that said where the school's agent runs were corrected: it is fetched from the school's site, and it runs in the parent's page.

## Round 3, 22 December 2026 (the last)

| Hook | Composition | 3D and light | Motion (from stills) | Type | Sound off | With narration |
| --- | --- | --- | --- | --- | --- | --- |
| 8 | 6 | 8 | 7 | 6 | 5 | 7 |

| What the critic found | What changed |
| --- | --- |
| The limit: the card is cut off, and 15,000 above the bug's 12,686 looks like no fix | The camera is further back. "The card now says: up to 15,000 tokens. Most used: 9,601." |
| "Those three were missing": the camera has left two of them | It stays on all twelve, and a pencil circles the three |
| The 85 seconds in Sentry: the two circled rows have no readable names | The page moves left, and each row has a small tag |
| Bug 3: the slip is cut off on the left, and a viewer without sound sees no leak | The slip fits. "[account] is my mask. The model wrote a number here." |
| The first fix: "a list" of what? | The voice now says "the school's list of tools" and "never needs a click" |
| Nothing on screen explains 10 to 22 seconds | Three captions |
| Only the bugs are numbered | "Fix 1", "Fix 2" and "Fix 3" are too, and the bug tags stay longer |
| Commas sink into the discs, so 12,725 reads as 12.725 | The numbers stand higher |
| "14.4 s" beside the bar reads as its length | "from 14.4 s" |
| The slow page's 30 s looks faster than the usual 33 s | "One chat, slow page: now it answers" |
| Motion blur falls apart into copies | The shutter is shorter: 0.36 of a frame instead of 0.5 |
| Small overlaps, cut labels, a red line that runs too far | Corrected, and seen in new stills |

These changes came after the last scores, so no critic has scored the finished film. Three rounds is our limit.

## The finished film, 22 December 2026

117.2 seconds, 3,516 frames, 1080p at 30 frames a second, -16.0 LUFS. Drawn in 12 parts on GitHub's free runners, from the `film` branch. It took 9.55 runner-hours, tests, stills and the small upload copy included.

Claude Code looked at about one frame a second of the whole film, and changed two things:

| What was wrong | What changed |
| --- | --- |
| A caption covered the top of "6,465" | The two captions are higher. Those 76 frames were drawn again. The other 3,440 match the first version (lowest SSIM 0.996, compared at 640 pixels wide) |
| The thumbnail said the same thing twice | One line is gone |

Claude Code can't hear, so it only measured the sound. Ryan listened to the film and approved it.
