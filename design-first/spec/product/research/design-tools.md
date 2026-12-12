# Design tools: Claude Design, Claude artifacts, Figma and open-design

Researched 2026-12-06 from official documentation where it exists. The
products were not used; a claim that rests on a third-party review, a search
summary or a page that did not load says so, and is listed again under
[Unverified](#unverified). The open-design section is a source review at one
commit.

This file replaces the track that covered Codex, Antigravity, Grok Build and
Muse. That research served only the removed bring-your-own-agent direction
(per-vendor plans, headless use, subscription terms, a remote MCP server and
an agent skill) and was deleted on 2026-12-06; it remains in git history at
commit `16cde8a` as `spec/product/research/agents-other-vendors.md`.

## Decisions

1. Element commenting copies the Claude Design gesture (click an element in the rendered prototype, a small anchored box opens, type the request) and fixes its documented weak spot. A saved comment becomes a visible chip in the chat composer, with the element's name and a thumbnail, and goes out with the next send or at once through one clearly labeled button. Nothing is sent on a mode switch. A comment is a durable chat attachment that cannot be lost.
2. Keep the three-way split Anthropic documents, in plain words: chat for big changes, a comment on a thing for a small targeted change, a direct tweak (text edit, simple sliders) for a visual nudge. One hint line, not a tutorial.
3. Undo, redo and version history are a headline feature: a visible undo and redo queue plus named, restorable checkpoints across design and stories, where one step undoes both sides of a linked change. Claude Design officially has no version history.
4. Sharing follows Claude artifacts, not Figma. Private by default; one Share button; audiences are only me, specific people by email, everyone in the team, anyone with the link; roles are viewer, commenter, editor. Viewers and commenters are always free; only editing needs a paid plan, held by the editor.
5. The owner is never billed because someone else clicked something. No per-seat team charge; invites default to viewer; any action that costs money shows the price and needs the payer's explicit confirmation.
6. The free plan caps no projects, pages or collaborators. It is already metered by its 10 calls; a free user keeps, views, shares and exports everything, and existing work is never locked.
7. Prototype-only sharing, app-preview sharing and restricted previews are on every plan.
8. The share dialog offers "share this version" or "always share latest", which maps onto preview then published and keeps a stakeholder's link stable while the design changes.
9. Turning sharing off is reversible: a link switches off and on again with the same URL and content.
10. Viewing and commenting never use anyone's calls; only an editor's chat sends do. The share dialog says so.
11. Project list: Figma's grid of thumbnails with Recents and "Shared with me", search, and a right-click or kebab menu of Rename, Duplicate, Move, Delete, with a Trash that restores. No left sidebar, no teams and drafts split, no Community; team switcher, billing, settings and account sit in one top-right menu. One flat list with an owner or shared filter.
12. Inside a project: one top bar with back to projects, the project name with a dropdown (rename, duplicate, version history, move to trash), undo and redo, and Preview and Share on the right. No tool palette.
13. "Make a copy" on a shared prototype when the owner allows it, by an owner toggle that is free on every plan.
14. From open-design, take the mechanism: stable element ids written by the generator, a postMessage-only bridge in a sandboxed iframe, comments as scoped attachments, manual edits patched by element id without a model call, and versions that record their originating prompt. Leave its developer surface behind (section 4).

## 1. Claude Design

| Topic | Finding | Source |
|---|---|---|
| Ways to refine | Four: inline comments on specific elements, direct text edits, Claude-generated adjustment sliders or knobs for spacing, color and layout, and asking in chat for a change across the whole design | https://www.anthropic.com/news/claude-design-anthropic-labs |
| Element commenting | Click directly on a part of the canvas and request a targeted change (the example: make this button's padding larger). Guidance: comments for component-level changes, chat for structural changes or anything needing explanation, direct editing for visual and spacing tweaks | https://support.claude.com/en/articles/14604416 |
| Known limitation | Inline comments occasionally do not appear on the page (still visible in a "comments view"), and comments may not be picked up by Claude. The official workaround is to paste the feedback into chat | https://support.claude.com/en/articles/14604416 |
| Comment box (third-party, not official) | A review shows a box anchored to an element with two buttons, "Comment" and "Send to Claude", says comments stick to elements, and reports that switching modes sometimes sent things to the model before the author was ready. It also reports no history or branching, so a bad AI change can stick, and that elements cannot be freely dragged as in Figma (as of that review) | https://www.builder.io/blog/claude-design |
| Undo and versions | "Claude Design doesn't have version history yet." Undo is Cmd/Ctrl+Z. To keep earlier work the user asks Claude to save the current state before trying another approach, and Claude confirms where it saved | https://support.claude.com/en/articles/14604416 |
| Sharing | Designs start private to the owner. A Share button sets who can open it and what they can do; roles are view, comment or edit. Keep private, share so anyone in the organization with the link can view, or grant edit access so colleagues can modify and chat with Claude together in a group conversation. Sharing settings cannot be changed from the mobile apps; simultaneous editing by several people is described as basic and unreliable | https://support.claude.com/en/articles/14604416 , https://www.anthropic.com/news/claude-design-anthropic-labs |
| Export and handoff | Export button, upper right: .zip, PDF, PPTX, Google Slides, standalone HTML, send to other tools (Canva and others), and handoff to Claude Code (local agent or Claude Code on the web). Claude packages a handoff bundle passed to Claude Code with a single instruction | https://support.claude.com/en/articles/14604416 , https://www.anthropic.com/news/claude-design-anthropic-labs |
| Availability and metering | Launched as a research preview for Pro, Max, Team and Enterprise (off by default for Enterprise). Usage counts against the subscription's limits, with optional extra usage | https://www.anthropic.com/news/claude-design-anthropic-labs |
| Folded into artifacts | The standalone site claude.ai/design closes on 2026-12-14; new designs are created as artifacts in Claude. Chats and comments do not migrate; moved projects become read-only in the standalone copy | https://support.claude.com/en/articles/17440474-move-from-standalone-claude-design-to-claude |

## 2. Claude artifacts

| Topic | Finding | Source |
|---|---|---|
| Private, then Share | Artifacts "start private to you". Share options: anyone with the link (all plans; on Team and Enterprise only if an Owner enabled external sharing), specific people by email (beta; paid plans; the invitee signs in with that email; pending invites expire after 30 days; up to 50 outside invitees per artifact), whole organization (Team and Enterprise), groups (Enterprise) | https://support.claude.com/en/articles/9547008-share-artifacts |
| Roles | Viewer (open, read comments), Commenter (plus add comments and download offered files), Editor (plus make changes). Editors from outside the organization cannot delete the artifact | https://support.claude.com/en/articles/9547008-share-artifacts |
| Viewers and accounts | Most anyone-with-the-link artifacts open without signing in; docs and sheets require sign-in and are view-only for link viewers. For published legacy artifacts, AI-powered features run against the viewer's own usage limits, not the owner's | https://support.claude.com/en/articles/9547008-share-artifacts |
| Unpublish is destructive | Unpublishing revokes public access, the same artifact cannot be republished (a new one must be created), and its stored data is permanently deleted | https://support.claude.com/en/articles/9547008-share-artifacts |
| Remix and duplicate | Current help describes no "Remix" button. For published legacy artifacts the documented path is Copy, new chat, paste, describe changes. Outside-organization editors can duplicate most artifacts into their own organization, and the copy survives access removal. Claude Code docs mention a "Duplicate" item in the artifact title menu | https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them , https://support.claude.com/en/articles/9547008-share-artifacts , https://code.claude.com/docs/en/artifacts |
| Versions and the share picker (Claude Code artifacts) | Each publish creates a new version at the same URL. The Share menu has an "Always share latest version" toggle and a version picker ("Sharing version 2"), an audience selector ("Everyone at <org>") and Copy link. People given access see each version but cannot change the page unless made Editor | https://code.claude.com/docs/en/artifacts |
| Comment to Claude (Claude Code artifacts) | Commenters leave threads on the page. A comment reaches Claude only when sent with a "Send to Claude" checkbox or an @claude mention, and only people who can edit may do so. Replies are labeled "Claude - via <name>". People with only the public link neither see nor add comments | https://code.claude.com/docs/en/artifacts |
| Select, then ask; batched edits | In a doc, highlight text, click "Edit with Claude", type the request, and Claude edits only that spot. For multi-file Markdown drafts, edit requests queue across files and are applied as a batch when the user sends the next message. Editing an earlier chat message branches a separate version of the chat with its own artifacts | https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them |
| Admin defaults | On Team and Enterprise, public sharing is off until an Owner turns on External sharing; turning it off again blocks existing public links without changing each artifact's audience | https://code.claude.com/docs/en/artifacts |

## 3. Figma

### File browser, menus and sharing

| Topic | Finding | Source |
|---|---|---|
| File browser | A left sidebar with a team or organization switcher, Recents (files you opened plus files and folders recently shared with you), Search, Drafts (with a Deleted files tab), All folders / Browse, Starred, Trash (per team), Admin (people, seats, billing, settings), Community, and a notifications bell. Account menu: profile picture, theme, account settings, switch accounts | https://help.figma.com/hc/en-us/articles/14381406380183 |
| File actions | Right-click on a file tile: Rename, Duplicate (the copy is named "Copy of ..."), Move file..., Move to trash (with a confirm), Restore from Trash (keeps permissions, comments, version history), Permanently delete (edit access required, irreversible), Show in project from Recents. The first two pages were read as search summaries, not opened (UNVERIFIED) | https://help.figma.com/hc/en-us/articles/360047512294 , https://help.figma.com/hc/en-us/articles/360038511533 , https://help.figma.com/hc/en-us/articles/18409526530967-Updates-to-how-drafts-work |
| In-file menus (UI3) | The Figma main menu sits at the top of the left sidebar (app commands, file creation, preferences); a dropdown beside the file name gives file actions (rename, version history, move); tools are in a bottom toolbar; a Minimize control collapses the panels. From the search snippet only: the article returned 404 on direct fetch (UNVERIFIED) | https://help.figma.com/hc/articles/23954856027159 |
| Share modal | Invite by comma-separated emails with a per-person permission (view or edit), then Send invite. Link audiences: Anyone, Your organization (Organization and Enterprise), a workspace (Enterprise), or Only invited people. Paid only: preventing viewers from copying, sharing or exporting. Link expiration is Enterprise only | https://help.figma.com/hc/en-us/articles/360040531773-Share-or-embed-files-and-prototypes |
| Prototype-only sharing | "Share prototype" (from the Present view) is on paid plans for Design files. On the Starter plan, viewers can still open the source file from the prototype view | https://help.figma.com/hc/en-us/articles/360040531773-Share-or-embed-files-and-prototypes |
| Passwords | Password protection on a file or on selected prototypes (Share prototype, set access to Anyone, check Password required). A file password also covers its prototypes; a set password cannot be viewed, only reset. Described as a paid-plan setting. Read as a search summary (UNVERIFIED) | https://help.figma.com/hc/en-us/articles/5726720100247-Add-password-protection-to-files-and-prototypes |

### Seats, prices and limits

| Topic | Finding | Source |
|---|---|---|
| Seat types | Full (edit design files), Dev, Collab, and free View (view and comment only). Admins are billed for all paid seats, assigned or not. Seat upgrade requests can be set to manual approval, manual unless a seat is free, or auto-approve; with no free seat, approval adds one on the next invoice. Moving someone to View does not reduce the seat count, it only frees the seat | https://help.figma.com/hc/en-us/articles/360039960434-Free-and-paid-seats-in-Figma |
| Prices per seat per month | Professional: Full $16, Dev $12, Collab $3. Organization: Full $55, Dev $25, Collab $5. Enterprise: Full $90, Dev $35, Collab $5. Organization and Enterprise are billed annually. View access needs no paid seat | https://www.figma.com/pricing/ |
| Starter limits | One team folder; up to 3 Design or Sites files, 3 FigJam files and 3 Slides files in it; unlimited drafts, shareable only as "can view" (edit access on drafts needs a paid plan); version history limited to 30 days; folders restricted to invited people need a paid plan | https://help.figma.com/hc/en-us/articles/13838684089751-Starter-plan-overview |
| Drafts since October 2024 | Drafts belong to a specific team, not one personal Drafts tab. Starter drafts support no other editors but unlimited viewers. A Starter team over its limits shows a "Locked" label | https://help.figma.com/hc/en-us/articles/18409526530967-Updates-to-how-drafts-work |

### Complaints to avoid

These are individual user reports on Figma's own forum, not measured data.

- Surprise seat billing is a long-running, repeated complaint: many threads from 2022 to 2026 about unexpected or accidental seat charges and refund requests. In "Unclear Figma billing practices" (May 2022) a freelancer reported $120 in charges for eight people on a file they meant to share with two; replies complain that users can upgrade themselves to editor with no billing warning, that invoices do not name the editors, and that defaulting people to restricted view required Enterprise. Sources: https://forum.figma.com/share-your-feedback-26/unclear-figma-billing-practices-20754 , https://forum.figma.com/report-a-problem-6/unexpected-charges-for-full-seats-due-to-accidental-permission-upgrades-request-for-refund-58229
- Other themes in thread titles: new members defaulting to paid Full seats, requests for unlimited files and projects on the free plan, and a locked Starter team where move and trash actions silently fail. Sources: https://forum.figma.com/suggest-a-feature-11/please-enable-unlimited-files-and-projects-for-all-users-even-on-the-free-starter-plan-42616 , https://forum.figma.com/report-a-problem-6/team-locked-over-starter-limits-move-file-and-trash-actions-silently-fail-55657

## 4. nexu-io/open-design

Source review of https://github.com/nexu-io/open-design (Apache-2.0) at commit
`de4359c`, 2026-12-06. It is the closest open implementation of
Claude-Design-style editing.

What it does:

| Area | How it works |
|---|---|
| Layout | A chat pane beside a tabbed preview |
| Element identity | Its skills tell the generator to put a stable `data-od-id` on every meaningful element |
| Bridge | A script injected into a sandboxed iframe (`allow-scripts`, never `allow-same-origin`, postMessage only) resolves a click to the closest `[data-od-id]` and posts the id, a selector, the tag, 160 characters of text, the bounding rectangle and the opening tag |
| Comments | Saved per conversation and sent as attachments, under a prompt block headed "Hard scope: change ONLY the elements identified below" |
| Fallbacks | Lasso multi-select, and drawing on a screenshot |
| Manual edit mode | Patches text, a link, an image or a token into the HTML by element id, with no agent turn |
| Versions | Per-file snapshots that store the originating prompt |
| Clarifying questions | A `<question-form>` block in the reply renders as a form |
| Design systems | A `DESIGN.md` plus a `tokens.css` |
| Preview loading | By URL or by `srcdoc` |

Not copied, because each is a developer surface the audience does not need or
a credential slop.tech does not hold: local CLI agents, model pickers,
bring-your-own keys, the file tree and code tabs, the plugin marketplace,
single-token auth, and user-supplied deploy tokens.

The gap it leaves: no stories model, and no path from a prototype to a built
app. Those two are slop.tech's own design problem.

## Unverified

Every item below is UNVERIFIED as of 2026-12-06.

- Whether a Claude Design comment is queued and attached to the next chat message or sent immediately. Official docs do not say. The only evidence of "Comment" and "Send to Claude" buttons is a third-party review (Builder.io) describing a screenshot; the product was not used.
- The exact behavior of Claude Design inside Claude after the move from the standalone site (comment UI, version history, roles). The migration article does not cover them, and the "no version history yet" statement may describe only one of the two surfaces.
- Whether a "Remix" button still exists on published Claude artifacts. Press reported it at the 2024 launch; the current help pages read do not mention it.
- Figma's in-file UI layout (main menu at the top of the left sidebar, file-name dropdown, bottom toolbar, exact positions of Share and Present). The official "Navigating UI3" page returned 404 on direct fetch; details come from search-result summaries and forum posts, and UI3 has changed over time.
- Figma file-browser details not confirmed on an official page: grid or list toggle, sort options, and the "create new file" controls. The file browser guide fetched does not describe them.
- Figma rename, duplicate, move and trash steps and the password-protection details come from search-result summaries of help.figma.com articles, not from pages opened directly.
- Whether Figma still offers a distinct "can view prototypes only" permission. A forum thread asks what happened to it; current help describes view and edit plus a separate Share prototype flow.
- Figma's three-pages-per-file Starter cap: stated in a 2021 Figma blog post and forum posts, not in the current Starter overview article. Figma prices and limits were read on 2026-12-06 and can change; the pricing page's Starter column limits were not clearly extractable.
- The scale of Figma seat-billing complaints. The evidence is many individual forum threads from 2022 to 2026, not a measured rate; no official Figma statement on the issue was found beyond support replies quoted by users.
- The open-design review describes commit `de4359c` only; later commits may differ.

## Sources

All read 2026-12-06.

Claude Design and artifacts
- https://www.anthropic.com/news/claude-design-anthropic-labs
- https://support.claude.com/en/articles/14604416
- https://support.claude.com/en/articles/17440474-move-from-standalone-claude-design-to-claude
- https://support.claude.com/en/articles/9547008-share-artifacts
- https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them
- https://code.claude.com/docs/en/artifacts
- https://www.builder.io/blog/claude-design (third-party review)

Figma
- https://help.figma.com/hc/en-us/articles/14381406380183
- https://help.figma.com/hc/en-us/articles/360047512294
- https://help.figma.com/hc/en-us/articles/360038511533
- https://help.figma.com/hc/en-us/articles/18409526530967-Updates-to-how-drafts-work
- https://help.figma.com/hc/articles/23954856027159
- https://help.figma.com/hc/en-us/articles/360040531773-Share-or-embed-files-and-prototypes
- https://help.figma.com/hc/en-us/articles/5726720100247-Add-password-protection-to-files-and-prototypes
- https://help.figma.com/hc/en-us/articles/360039960434-Free-and-paid-seats-in-Figma
- https://www.figma.com/pricing/
- https://help.figma.com/hc/en-us/articles/13838684089751-Starter-plan-overview
- https://forum.figma.com/share-your-feedback-26/unclear-figma-billing-practices-20754
- https://forum.figma.com/report-a-problem-6/unexpected-charges-for-full-seats-due-to-accidental-permission-upgrades-request-for-refund-58229
- https://forum.figma.com/suggest-a-feature-11/please-enable-unlimited-files-and-projects-for-all-users-even-on-the-free-starter-plan-42616
- https://forum.figma.com/report-a-problem-6/team-locked-over-starter-limits-move-file-and-trash-actions-silently-fail-55657

open-design
- https://github.com/nexu-io/open-design (Apache-2.0, commit `de4359c`)
