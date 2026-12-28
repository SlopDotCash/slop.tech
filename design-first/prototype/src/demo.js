/* The Demo tray: prototype-only drivers outside #app, never specified or built. A screen file adds its own with
   VC.demo(name, label(state), when(state, screen), run(state)); the journeys press them with demo(name). */
(() => {
  const { esc, model } = VC;
  let open = false;
  const here = (s) => (VC.route().name === "project" ? VC.project() : null);

  VC.demo("new-person", () => "Start again as a new person on Free", () => true, (s) => {
    model.signOut();
    s.ui = model.freshUI(null, s.ui.theme);
    let email = "ada@example.com";
    for (let n = 2; s.people.some((p) => p.email === email || p.id === `u-${model.slug(email)}`); n += 1) email = `ada${n}@example.com`;
    model.signUp({ name: "Ada Brandt", email });
    VC.go("projects");
  });
  VC.demo("last-call", () => "Leave enough for one Normal message", (s) => s.signedIn && model.creditsLeft() > 0.1, (s) => { s.me.plan.units = 200000; (s.me.plan.lots || []).forEach((lot) => { lot.units = 0; }); });
  VC.demo("fail-send", () => "The next message fails", (s) => !!here(s) && !s.ui.failSend, (s) => { s.ui.failSend = true; VC.toast("The next message will fail"); });
  VC.demo("viewer-comment", () => "A viewer comments on the design", (s) => !!here(s) && !!model.elements(here(s)).length, (s) => {
    const p = here(s);
    const e = model.elements(p).find((x) => x.kind === "button") || model.elements(p)[0];
    model.addComment(p.id, { el: e.id, text: "Can this be easier to spot?", by: "Tom Okafor", viewer: true });
    VC.toast("Tom Okafor commented on the design");
  });
  VC.demo("other-edit", () => "Jonas changes a heading", (s) => !!here(s) && model.elements(here(s)).some((e) => e.kind === "heading"), (s) => {
    const p = here(s);
    const e = model.elements(p).find((x) => x.kind === "heading");
    const me = s.meId;
    s.meId = "u-jonas";
    model.editText(p.id, e.id, `${e.words}, tonight`);
    s.meId = me;
    if (!p.present.includes("u-jonas")) p.present.push("u-jonas");
  });
  VC.demo("finish-build", () => "Finish the build now", (s) => !!here(s) && !!here(s).build && here(s).build.state === "running", (s) => { model.finishBuild(here(s).id); });
  VC.demo("fail-build", () => "The build cannot be repaired", (s) => !!here(s) && !!here(s).build && here(s).build.state === "running" && !s.ui.failBuild, (s) => { s.ui.failBuild = true; VC.toast("This build will fail while checking"); });
  VC.demo("email", () => "Open the newest email", (s) => !!s.outbox.length, (s) => {
    const mail = s.outbox[0];
    if (mail.project) model.openProject(mail.project);
    VC.go(mail.go);
  });
  VC.demo("offline", (s) => (s.ui.offline ? "Restore live updates" : "Drop live updates"), (s) => s.signedIn, (s) => { s.ui.offline = !s.ui.offline; });
  VC.demo("fail-load", () => "Fail the next page", (s) => s.signedIn && !s.ui.failNext, (s) => { s.ui.failNext = true; VC.toast("The next page you open will fail to load"); });

  const paint = (s, at) => {
    let tray = document.getElementById("demo");
    if (!tray) {
      document.body.insertAdjacentHTML("beforeend", '<div class="demo" id="demo" aria-label="Demo"></div>');
      tray = document.getElementById("demo");
    }
    tray.innerHTML = `<button type="button" data-demo-toggle aria-expanded="${open}">Demo</button>
      ${open ? `<div class="demo-items" role="menu">${VC.demos.filter((d) => d.when(s, at)).map((d) => `<button type="button" role="menuitem" data-demo="${d.name}">${esc(d.label(s))}</button>`).join("")}</div>` : ""}`;
  };
  VC.afterRender(paint);

  document.addEventListener("click", (ev) => {
    if (ev.target.closest("[data-demo-toggle]")) { open = !open; paint(VC.state, VC.current()); return; }
    const item = ev.target.closest("[data-demo]");
    if (!item) return;
    open = false;
    const before = location.hash;
    VC.demos.find((d) => d.name === item.dataset.demo).run(VC.state);
    if (location.hash === before) VC.render();
  });
})();
