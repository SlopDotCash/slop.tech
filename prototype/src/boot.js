/* The clock: once a second sends stream and land, builds move and domains settle (VC.model.tick). */
VC.tick((s) => VC.model.tick(s));
VC.boot(VC_SEED);
