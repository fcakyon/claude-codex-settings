# Interface copy

Words in an app are controls, not documentation. Start with none and add back only what someone needs in order to act.

## Delete words first

Cover each line with your thumb. If the person would still press the right thing, delete the line. Apply this to headings, helper text, captions, status lines and dialogs before you polish a single word.

| Before                                                                                                                                                  | After                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| **Use your ChatGPT or Claude plan** · "Ask answers on the plan you already pay for, while this Mac is on. Sign in once and we keep it connected." | **Connect your AI**                                |
| `Claude` · "Ready to answer. Signed in on this Mac." · **Turn off**                                                                                     | `Claude` `Max` · ✓ Connected                       |
| `ChatGPT` · "Not connected yet. Connect to use it in Ask." · **Connect**                                                                                | `ChatGPT` · **Connect**                            |
| `30 failed` · **Retry failed**                                                                                                                          | `30 imports need an API key.` · **Add key**        |
| `Queued`                                                                                                                                                | `File received. You can close this tab.`           |
| `Version 2.4.1 is ready` · **Update to 2.4.1**                                                                                                          | **Update**                                         |

## Rules

- **Name the action in two to four everyday words** that someone would say aloud: **Connect your AI**, **Add calendar**, **Save 3 contacts**. How it works, what it saves and who pays stay out of the label.
- **One name per thing, one thing per name.** Use the same words in the menu, the page heading, setup and the docs. Rename one of two neighbors that read alike.
- **Say nothing when all is well.** A row is a name, its short facts as chips (`Max`, an account, a date) and its control. Sentences appear only when something failed, and then they name the cause and hold the fix.
- **At most one line under a heading**, about 10 to 12 words, and only when it says something the heading and controls do not.
- **Trim words, not meaning.** Known icons such as `+` and search stand alone with an accessible name and a tooltip. A count keeps a visible noun (`Pending 3`), because tooltips never appear on touch.
- **Leave out what only the team knows**: versions, IDs, queue counts, storage terms, default origins (`Added by you`) and phrases from the brief.
- **Keep the words that protect people**: what gets deleted, recorded, sent or charged, and what a failed action needs next.
- **Busy buttons show the spinner alone** with an accessible name such as `Syncing…`. When the app retries by itself, say so and offer no button.
