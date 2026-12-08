// spec/containers/pool.md, "Only a started task holds a container"; spec/containers/pool.md, "A task's container is let go once its task is merged or ended"
lemma WithoutFilters(p: Pool, container: string)
  ensures without(p, container).held == ProofLib.Filter((h: Held) => (h.container != container), p.held)
{
}

lemma without_ensures(p: Pool, container: string)
  ensures (inv(p) ==> alwaysAtMostOneSpare(without(p, container)))
  ensures (inv(p) ==> alwaysHeldContainersAreNamed(without(p, container)))
  ensures (inv(p) ==> alwaysWaitsWithinLimits(without(p, container)))
  ensures (inv(p) ==> alwaysSpareYoungerThanQuiet(without(p, container)))
  ensures (inv(p) ==> alwaysStoppedKeepsNoSpare(without(p, container)))
  ensures (inv(p) ==> stepEachSpareIsGivenOnce(p, "without", without(p, container)))
  ensures (inv(p) ==> stepSpareIsNotTakenFromAnActiveProject(p, without(p, container)))
{
  if inv(p) {
    WithoutFilters(p, container);
    forall h | h in without(p, container).held ensures h.container != "" {
      ProofLib.FilterMember((h: Held) => (h.container != container), p.held, h);
    }
  }
}

lemma letGo_ensures(p: Pool, container: string)
  ensures (inv(p) ==> canLetGo(p, container) ==> alwaysAtMostOneSpare(letGo(p, container)))
  ensures (inv(p) ==> canLetGo(p, container) ==> alwaysHeldContainersAreNamed(letGo(p, container)))
  ensures (inv(p) ==> canLetGo(p, container) ==> alwaysWaitsWithinLimits(letGo(p, container)))
  ensures (inv(p) ==> canLetGo(p, container) ==> alwaysSpareYoungerThanQuiet(letGo(p, container)))
  ensures (inv(p) ==> canLetGo(p, container) ==> alwaysStoppedKeepsNoSpare(letGo(p, container)))
  ensures (inv(p) ==> canLetGo(p, container) ==> stepEachSpareIsGivenOnce(p, "letGo", letGo(p, container)))
  ensures (inv(p) ==> canLetGo(p, container) ==> stepSpareIsNotTakenFromAnActiveProject(p, letGo(p, container)))
{
  without_ensures(p, container);
}

lemma loseTask_ensures(p: Pool, container: string)
  ensures (inv(p) ==> canLoseTask(p, container) ==> alwaysAtMostOneSpare(loseTask(p, container)))
  ensures (inv(p) ==> canLoseTask(p, container) ==> alwaysHeldContainersAreNamed(loseTask(p, container)))
  ensures (inv(p) ==> canLoseTask(p, container) ==> alwaysWaitsWithinLimits(loseTask(p, container)))
  ensures (inv(p) ==> canLoseTask(p, container) ==> alwaysSpareYoungerThanQuiet(loseTask(p, container)))
  ensures (inv(p) ==> canLoseTask(p, container) ==> alwaysStoppedKeepsNoSpare(loseTask(p, container)))
  ensures (inv(p) ==> canLoseTask(p, container) ==> stepEachSpareIsGivenOnce(p, "loseTask", loseTask(p, container)))
  ensures (inv(p) ==> canLoseTask(p, container) ==> stepSpareIsNotTakenFromAnActiveProject(p, loseTask(p, container)))
{
  without_ensures(p, container);
}
