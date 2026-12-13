# slop.tech

What slop.tech must do, area by area. A person who cannot program designs an
app by talking, sees the design and its stories change together, and turns
the design into a published app. Why each area exists is in the
[PRD](./product/prd.md), which names the area that holds each requirement.

A project, from prompt to product:

- [Web](./web/): what a person sees: Home, Sign in, Projects and a project's tabs
- [Projects](./projects/): a project and its repository
- [Design](./design/): one design document per project: screens, stories, comments and versions
- [Chat](./chat/): one conversation per project: each send holds its calls, asks once and lands as one version or uses nothing
- [Builds](./builds/): Create app and Update app: a build holds its calls, plans its steps and shows them until Preview ready
- [Swarm](./swarm/): a build's goal split into tasks that run in parallel
- [Review](./review/): a prototype a client can comment on

What runs it:

- [Models](./models/): every model call, through one gateway and recorded
- [Containers](./containers/): the box work happens in
- [Cache](./cache/): everything generated, stored once
- [Checks](./checks/): every change simulated, proved and tested
- [Hosting](./hosting/): the preview, the published app, its name and its domain
- [System](./system/): leases, so work runs only while its team may work
- [Delivery](./delivery/): every cross-cell message applied once

Who drives it and who pays:

- [Identity](./identity/): accounts, own spaces and teams
- [Billing](./billing/): plans, calls and Stripe

Kinds shared across areas:

- [Wire](./kinds/wire.md): durable cross-area messages between cells
- [Tool](./kinds/tool.md): external actions and reads across web, agent, CLI and reply surfaces
