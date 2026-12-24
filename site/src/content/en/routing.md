# Key switching and routing policies

When a request comes in, SynaRoute tries your keys in order. If one doesn't work, it moves on to the next within the same request, so the client doesn't have to send it again. This page covers when that happens, in what order, and how to use the optional routing policies.

## The order keys are tried in

1. Keys that offer the requested model come first, then keys we can't be sure about, then keys that could only answer with a different model.
2. Within each group, keys whose balance has run out move back, and keys over the budget you set move back further.
3. Everything else follows the order on the page, top to bottom.

An empty balance or a spent budget only moves a key back. It is still tried if everything ahead of it fails. Budgets are cumulative and in US dollars.

## When a key is skipped

| What happened | What SynaRoute does | For how long |
| --- | --- | --- |
| 3 failures in a row | Pauses the key | 60 seconds. One success clears it |
| 404 for one model | Skips that model on that key. Its other models still work | 2 minutes, doubling each time, up to 30 minutes |
| 3 models skipped on one key | Pauses the key | 60 seconds |
| Rate limited, with a wait time | Waits as long as the upstream asked | Up to 5 minutes |

If every key is being skipped, you don't get an error straight away. All of them are tried once more, in the usual order.

### Which failures count

- **They count**: an invalid or rejected key (401, 402, 403 and similar), no connection, a timeout.
- **They don't count**: a problem with the request itself (400, 422), rate limiting (429), or a server error at the upstream (5xx). SynaRoute still moves on to the next key, but doesn't pause this one, because the key isn't at fault.

The health mark next to a key comes from a background check. It's there for you to look at and doesn't decide where real requests go.

## When an answer stops halfway

Once an answer has started streaming, it can't be restarted with another key. If the upstream sends nothing for 180 seconds, SynaRoute ends the answer and tells the client it failed, so you aren't left waiting. That counts as one failure for the key, which steers later requests away from a key that keeps doing it.

## When nothing works

- If at least one key had a temporary problem, the client gets a 529 with the earliest time to try again. Clients such as Claude Code wait and retry by themselves.
- If every key failed for a reason that retrying won't fix, such as invalid keys, the client gets the original error, so you can see what needs fixing.
- If only certain keys offer the model you picked and all of them are paused, the client gets a 503 with the time they come back. SynaRoute doesn't quietly answer with a different model.

## Seeing which key was used

Expand a request in Logs to see every key it tried, why each one failed and which model answered.

Programs can read the same thing from a response header:

```text
X-SynaRoute-Decision: key=relay-b; model=claude-opus-5-5; attempts=2; latency_ms=1240
```

It never contains keys or upstream addresses.

## Routing policies

Routing policies are optional and all off by default. They work for Claude CLI, Codex and Claude Desktop. Set up the client's keys first.

### Scenes

Save a set of choices as a scene and switch to all of it at once: a cheaper key for everyday work, say, and a faster one before a deadline.

1. Press Create from current setup, name it and tick the clients to include.
2. Choose the primary key, the model and any other options, then press Save scene only. Nothing changes yet.
3. When you want to use it, press Preview application, compare the current and new settings for each client, and press Confirm application.

A preview is valid for ten minutes. A scene doesn't copy keys and doesn't start or stop any client.

### Session affinity

Many upstreams cache the earlier part of a conversation, so staying on one key is cheaper and faster.

| Option | Effect |
| --- | --- |
| Off | Every request follows the normal order |
| This turn | Requests within one turn stay on the same key where possible |
| Entire session | The whole conversation stays on the same key where possible |
| Cache-aware | Stays only while the upstream's cache is still warm |

"Where possible" matters: if the key fails, is rate limited or runs out of credit, SynaRoute still switches.

Conversations are recognised by a session ID. Claude Code and Codex send one; other programs can add an `x-synaroute-session-id` header. Requests without one are never mixed into another conversation.

### Intent routing

Let a judge model look at what you're asking for and choose the model: a cheap one for writing tests, a strong one for changing the architecture.

1. Press Add routing group and set a default model.
2. Choose a key and a model to do the judging.
3. Add rules: what the user wants to do, and the model to use for it.
4. Save, then pick this Auto entry in the client's model menu.

Good to know:

- It only works when you pick the Auto entry. Choose an ordinary model and the rules don't apply.
- Each new question is judged at most once, for up to 4 seconds. If there's no answer, the default model is used.
- Your latest message and the rules are sent to the judge model, and its key is charged.
- Each client can have 16 groups with 16 rules each.
- After adding or removing a group, restart Codex or Claude Desktop to see it.

### Sensitive content

Check requests on this computer before they leave it.

| Option | When something is found |
| --- | --- |
| Off | No check |
| Warn only | Records a warning. **The original text is still sent** |
| Block matching requests | Nothing is sent, and the client is told it was blocked |
| Redact before sending | Replaces what was found with placeholders and sends the rest |

It can find API keys, tokens and private keys, email addresses, mainland China phone numbers and words of your own (up to 100, at least 3 characters each, stored encrypted).

To find out whether a piece of text would be caught, use Local test scan. Nothing leaves your computer.

> **It doesn't catch everything.** Images, attachments and encrypted reasoning aren't checked, and neither are clients that don't go through SynaRoute or consultations started on the Brain Aggregation page. No match doesn't mean the text is safe to send.

## Common questions

### Why wasn't my first key used?

There are four usual reasons: it doesn't offer the model you asked for; it just failed several times and is paused for 60 seconds; its balance came back as 0; or it is over the budget you set. Logs shows what was skipped.

### I added a backup key and still get errors

Look at why each key failed in Logs. If they all returned 400, the problem is probably in the request, and no key will fix it.

### I set up an Auto entry but the model doesn't change

Make sure you picked the Auto entry in the client and not an ordinary model. Then check that the group is enabled and its judge key works.
