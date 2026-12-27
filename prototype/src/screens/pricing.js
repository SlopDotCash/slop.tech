// spec/billing/index.md, "Story: Know what everything costs"
VC.screen("pricing", {
  shell: "public", title: "Pricing",
  enter: (s) => history.replaceState({ ...history.state, signedOutPricing: !s.me.signedIn }, ""),
  render: (s) => {
    const { seg, params } = VC.route();
    return `<slop-studio view="${seg === "usage" ? "estimator" : "pricing"}" cadence="${params.cadence === "year" ? "year" : "month"}"${s.me.signedIn ? " signed-in" : ""}></slop-studio>`;
  },
});
