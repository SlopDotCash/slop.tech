# slop.tech

What slop.tech must do, area by area. A person who cannot program designs an
app by talking, sees the design and its stories change together, and turns
the design into a published app. Why each area exists is in the
[PRD](./product/prd.md), which names the area that holds each requirement.

A project, from prompt to product:

- [Web](./web/): what a person sees: Home, Sign in, Projects and a project's tabs
- [Projects](./projects/): a project and its repository
- [Design](./design/): one design document per project: screens, stories, comments and versions
- [Chat](./chat/): one chat per project, its threads, and what is running
- [Swarm](./swarm/): a goal split into parallel work
- [PRD](./prd/): requirements linked to stories, both ways
- [Review](./review/): a prototype a client can comment on

What runs it:

- [Models](./models/): every model call, through one gateway and recorded
- [Containers](./containers/): the box work happens in
- [Cache](./cache/): everything generated, stored once
- [Checks](./checks/): every change simulated, proved and tested
- [Hosting](./hosting/): previews, production and rollback
- [Builds](./builds/): apps for each store, and devices to try them on

Who drives it and who pays:

- [Agents](./agents/): the user's own subscriptions and what happens at a limit
- [Handoff](./handoff/): connecting an agent, and moving work between machine and cloud
- [Approvals](./approvals/): answers and approvals from anywhere
- [Identity](./identity/): organizations and roles
- [Billing](./billing/): the wallet, the cap and the trial
- [Keys](./keys/): deal keys

Kinds shared across areas:

- [Wire](./kinds/wire.md): durable cross-area messages between cells
- [Tool](./kinds/tool.md): external actions and reads across web, agent, CLI and reply surfaces
