# Using Brain Aggregation

Put one question to several models at once, then let a decider you choose read all the answers and give you one conclusion. It suits work where a single model tends to miss things: code review, comparing options, tracking down a stubborn bug.

Every extra model is an extra call, charged to its own key.

## Your first consultation

1. Choose Brain Aggregation on the left, then pick the client at the top of the page. Members, decider and folder are saved separately for each client.
2. Write your question and, if you like, pick a focus: General, Debug, Compare or Code review.
3. Check which models will be used. If nothing is set up yet, SynaRoute takes one model from each usable key and makes the first one the decider. Change them below if they aren't right.
4. Press Start consultation, or `Ctrl+Enter` (`⌘+Enter` on a Mac).

Above the answer you can see how many members it draws on. To ask something else, edit the question and send it again; every round stands on its own.

You need at least one key with a secret and a model. With just one, the decider answers alone.

## Letting it change files

By default you only get an answer and no file is touched. To have files changed:

1. Choose a folder under Project folder.
2. Tick Include file preview, or read the answer first and then press Preview files. Either way it takes one more model call.
3. Go through the list: which files are new, which are replaced and which were rejected. You can open each one and read all of it.
4. When you're happy with it, press the Write button under the list.

Files are backed up in the same folder before they are replaced, with `.synaroute.bak` added to the name. SynaRoute never writes outside the folder, to files such as `.env` that hold secrets, or inside `.git`. It also won't overwrite a file you changed after the preview.

If you change the question, the members or the folder, the old preview no longer applies and you need a new consultation.

## Members and the decider

- **Members** answer in parallel. Two or three are enough. Choose different vendors to get genuinely different views.
- **Final decider** is required. It reads every answer before concluding, so use your strongest model.
- **Summarizer** is used only with Compressed summary. Leave it empty to use the decider.

If you want to keep a key for consultations only, disable it and tick Allow in brain aggregation.

## Options

| Option | What it does |
| --- | --- |
| Compressed summary / Full context | Shorten the answers before the decider sees them, or pass them on unchanged. The first saves quota, the second keeps everything |
| Concurrency limit | How many members are asked at once. The rest wait their turn; none are dropped |
| Whole-round budget | The time limit for one round, covering members, summary and decision. When time runs out, it carries on with the answers it has |
| Enable file retrieval | Finds relevant files in the project folder and sends them along. Max context tokens sets how much |
| Let participants retrieve on demand | Members decide for themselves which files to read. They can only read, never write. Every extra step sends the conversation again, so **it uses noticeably more quota**. Off by default |
| Auto-follow most recent active project | Uses the project you last opened in Claude CLI or Codex |
| Code index (codegraph) | If codegraph is installed, sends individual functions instead of whole files |

## Dynamic reasoning

A judge model first looks at how hard the question is, and the reasoning effort of the members and the decider is adjusted to match. It's off by default, and you choose which models it may adjust.

The judging can be done by an online service or by Laya on your own computer. An online service receives the text of your question. With Laya, your question never leaves the computer, and it only ever raises the effort for hard questions. On Windows it installs with one click, takes about 3.5 GB of disk space and uses about 1.6 GB of memory while running.

## Using it from Codex or Claude Code

On the Brain Aggregation page, press Connect next to Connect to client and restart the client. Then ask it to "use synaroute_ai to analyse …". Used this way, it only returns an answer and never changes your files. Details are in [Connecting through MCP](/en/docs/mcp).

## Common questions

### Only the decider answered

Every member call failed. Logs shows why; usually it's an expired key, a wrong model name or a timeout.

### It asks for a context window

Keys that use the Anthropic protocol have to say how long the answer may be, and SynaRoute doesn't know how large this model is. Edit the key and enter the context window next to the model.

### Retrieval is on, but the model says it saw no files

Check the folder first. In a large project, installing ripgrep makes the search faster and more complete.

### It takes a long time

A round is as slow as its slowest member. Find out which one it is in Logs and replace it, or lower Whole-round budget.
