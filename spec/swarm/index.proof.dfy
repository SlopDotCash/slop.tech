// spec/swarm/index.md, "The build plans a draft's tasks one by one, each needing only tasks planned before it, then sets the goal running"; spec/swarm/index.md, "A goal is done only when every task is merged and the checks on the result pass"
lemma PlanTaskNumbers(g: Goal, needs: seq<int>, by_: Actor)
  ensures forall x :: x in planTask(g, needs, by_).numbers <==> (x in g.numbers || x == g.count)
{
  forall x ensures x in ProofLib.Filter((set_x: int) => !((set_x in g.numbers)), [g.count]) <==> (x in [g.count] && !((x in g.numbers))) {
    ProofLib.FilterMember((set_x: int) => !((set_x in g.numbers)), [g.count], x);
  }
  assert planTask(g, needs, by_).numbers == g.numbers + ProofLib.Filter((set_x: int) => !((set_x in g.numbers)), [g.count]);
}

lemma RecordChecksNumbers(g: Goal, passed: bool, by_: Actor)
  requires !passed && g.fixes < repairLimit
  ensures forall x :: x in recordChecks(g, passed, by_).numbers <==> (x in g.numbers || x == g.count)
{
  forall x ensures x in ProofLib.Filter((set_x: int) => !((set_x in g.numbers)), [g.count]) <==> (x in [g.count] && !((x in g.numbers))) {
    ProofLib.FilterMember((set_x: int) => !((set_x in g.numbers)), [g.count], x);
  }
  assert recordChecks(g, passed, by_).numbers == g.numbers + ProofLib.Filter((set_x: int) => !((set_x in g.numbers)), [g.count]);
}

lemma AddedTask(g: Goal, after: Goal, t: Task)
  requires alwaysTasksAreNumbered(g)
  requires after.tasks == g.tasks[g.count := t]
  requires forall k :: k in after.numbers <==> (k in g.numbers || k == g.count)
  ensures forall k :: k in g.numbers ==> taskAt(after, k) == taskAt(g, k)
  ensures taskAt(after, g.count) == t
  ensures forall k :: k in after.numbers ==> (k in g.numbers || k == g.count)
{
  forall k | k in g.numbers
    ensures taskAt(after, k) == taskAt(g, k)
  {
    assert k < g.count;
  }
}

lemma planTask_ensures(g: Goal, needs: seq<int>, by_: Actor)
  ensures (inv(g) ==> canPlanTask(g, needs, by_) ==> alwaysADraftStartedNothing(planTask(g, needs, by_)))
  ensures (inv(g) ==> canPlanTask(g, needs, by_) ==> alwaysTasksAreNumbered(planTask(g, needs, by_)))
  ensures (inv(g) ==> canPlanTask(g, needs, by_) ==> alwaysANeedComesFirst(planTask(g, needs, by_)))
  ensures (inv(g) ==> canPlanTask(g, needs, by_) ==> alwaysOnlyAWorkingTaskIsBusy(planTask(g, needs, by_)))
  ensures (inv(g) ==> canPlanTask(g, needs, by_) ==> alwaysRepairsAreLimited(planTask(g, needs, by_)))
  ensures (inv(g) ==> canPlanTask(g, needs, by_) ==> alwaysDoneIsCheckedAndMerged(planTask(g, needs, by_)))
  ensures (inv(g) ==> canPlanTask(g, needs, by_) ==> alwaysStartedAfterItsNeeds(planTask(g, needs, by_)))
  ensures (inv(g) ==> canPlanTask(g, needs, by_) ==> alwaysOnlyAHaltedGoalEndsATask(planTask(g, needs, by_)))
  ensures (inv(g) ==> canPlanTask(g, needs, by_) ==> alwaysSuspendedIsNotRunning(planTask(g, needs, by_)))
  ensures (inv(g) ==> canPlanTask(g, needs, by_) ==> alwaysAStartedTaskHasItsContainer(planTask(g, needs, by_)))
  ensures (inv(g) ==> canPlanTask(g, needs, by_) ==> stepMergedStaysMerged(g, planTask(g, needs, by_)))
  ensures (inv(g) ==> canPlanTask(g, needs, by_) ==> stepHaltedStaysHalted(g, planTask(g, needs, by_)))
{
  if inv(g) && canPlanTask(g, needs, by_) {
    var after := planTask(g, needs, by_);
    PlanTaskNumbers(g, needs, by_);
    AddedTask(g, after, noTask.(needs := needs));
  }
}

lemma recordChecks_ensures(g: Goal, passed: bool, by_: Actor)
  ensures (inv(g) ==> canRecordChecks(g, passed, by_) ==> alwaysADraftStartedNothing(recordChecks(g, passed, by_)))
  ensures (inv(g) ==> canRecordChecks(g, passed, by_) ==> alwaysTasksAreNumbered(recordChecks(g, passed, by_)))
  ensures (inv(g) ==> canRecordChecks(g, passed, by_) ==> alwaysANeedComesFirst(recordChecks(g, passed, by_)))
  ensures (inv(g) ==> canRecordChecks(g, passed, by_) ==> alwaysOnlyAWorkingTaskIsBusy(recordChecks(g, passed, by_)))
  ensures (inv(g) ==> canRecordChecks(g, passed, by_) ==> alwaysRepairsAreLimited(recordChecks(g, passed, by_)))
  ensures (inv(g) ==> canRecordChecks(g, passed, by_) ==> alwaysDoneIsCheckedAndMerged(recordChecks(g, passed, by_)))
  ensures (inv(g) ==> canRecordChecks(g, passed, by_) ==> alwaysStartedAfterItsNeeds(recordChecks(g, passed, by_)))
  ensures (inv(g) ==> canRecordChecks(g, passed, by_) ==> alwaysOnlyAHaltedGoalEndsATask(recordChecks(g, passed, by_)))
  ensures (inv(g) ==> canRecordChecks(g, passed, by_) ==> alwaysSuspendedIsNotRunning(recordChecks(g, passed, by_)))
  ensures (inv(g) ==> canRecordChecks(g, passed, by_) ==> alwaysAStartedTaskHasItsContainer(recordChecks(g, passed, by_)))
  ensures (inv(g) ==> canRecordChecks(g, passed, by_) ==> stepMergedStaysMerged(g, recordChecks(g, passed, by_)))
  ensures (inv(g) ==> canRecordChecks(g, passed, by_) ==> stepHaltedStaysHalted(g, recordChecks(g, passed, by_)))
{
  if inv(g) && canRecordChecks(g, passed, by_) {
    var after := recordChecks(g, passed, by_);
    if !passed && g.fixes < repairLimit {
      RecordChecksNumbers(g, passed, by_);
      AddedTask(g, after, noTask);
    }
  }
}
