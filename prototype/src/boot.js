/* The clock: once a second sends stream and land, builds move and domains settle (VC.model.tick). A reload keeps the session. */
VC.tick((s) => VC.model.tick(s));
addEventListener("pagehide", () => VC.model.keep(VC.state));
VC.boot(VC.model.revive() || VC_SEED);
