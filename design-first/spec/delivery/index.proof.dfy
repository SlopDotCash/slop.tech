// spec/delivery/index.md, "A step commits with its outbox row"; spec/delivery/index.md, "An outbox row goes only after the receiver applied it"
lemma CommitStepIs(d: Delivery)
  ensures commitStep(d).made == d.made + ProofLib.Filter((set_x: int) => !((set_x in d.made)), [(d.emitted + 1)])
  ensures commitStep(d).outbox == d.outbox + ProofLib.Filter((set_x: int) => !((set_x in d.outbox)), [(d.emitted + 1)])
{
}

lemma CommitStepAddsOne(d: Delivery)
  ensures forall x :: x in commitStep(d).made <==> (x in d.made || x == d.emitted + 1)
  ensures forall x :: x in commitStep(d).outbox <==> (x in d.outbox || x == d.emitted + 1)
{
  CommitStepIs(d);
  forall x ensures x in commitStep(d).made <==> (x in d.made || x == d.emitted + 1) {
    ProofLib.FilterMember((set_x: int) => !((set_x in d.made)), [(d.emitted + 1)], x);
  }
  forall x ensures x in commitStep(d).outbox <==> (x in d.outbox || x == d.emitted + 1) {
    ProofLib.FilterMember((set_x: int) => !((set_x in d.outbox)), [(d.emitted + 1)], x);
  }
}

lemma commitStep_ensures(d: Delivery)
  ensures (inv(d) ==> canCommitStep(d) ==> alwaysAppliedOnce(commitStep(d)))
  ensures (inv(d) ==> canCommitStep(d) ==> alwaysOnlyEmitted(commitStep(d)))
  ensures (inv(d) ==> canCommitStep(d) ==> alwaysKeptUntilApplied(commitStep(d)))
{
  if inv(d) && canCommitStep(d) {
    CommitStepAddsOne(d);
  }
}

// spec/delivery/index.md, "A message is applied only if the inbox has not seen it, and is always acknowledged"
lemma DeliverIs(d: Delivery, j: int)
  requires 0 <= j < |d.net|
  ensures d.net[j] !in d.inbox ==> deliver(d, j).inbox == d.inbox + ProofLib.Filter((set_x: int) => !((set_x in d.inbox)), [d.net[j]])
  ensures d.net[j] !in d.inbox ==> deliver(d, j).applied == d.applied + 1
  ensures d.net[j] in d.inbox ==> deliver(d, j).inbox == d.inbox && deliver(d, j).applied == d.applied
  ensures deliver(d, j).acks == d.acks + [d.net[j]]
  ensures deliver(d, j).net == d.net[0..j] + d.net[(j + 1)..]
  ensures deliver(d, j).outbox == d.outbox && deliver(d, j).made == d.made && deliver(d, j).emitted == d.emitted
{
}

lemma DeliverAddsOne(d: Delivery, j: int)
  requires 0 <= j < |d.net|
  ensures d.net[j] !in d.inbox ==> deliver(d, j).inbox == d.inbox + [d.net[j]]
{
  DeliverIs(d, j);
  if d.net[j] !in d.inbox {
    ProofLib.FilterCons((set_x: int) => !((set_x in d.inbox)), [d.net[j]]);
    ProofLib.FilterNil((set_x: int) => !((set_x in d.inbox)), [d.net[j]][1..]);
  }
}

lemma deliver_ensures(d: Delivery, j: int)
  ensures (inv(d) ==> canDeliver(d, j) ==> alwaysAppliedOnce(deliver(d, j)))
  ensures (inv(d) ==> canDeliver(d, j) ==> alwaysOnlyEmitted(deliver(d, j)))
  ensures (inv(d) ==> canDeliver(d, j) ==> alwaysKeptUntilApplied(deliver(d, j)))
{
  if inv(d) && canDeliver(d, j) {
    DeliverIs(d, j);
    DeliverAddsOne(d, j);
    var id := d.net[j];
    assert d.net == d.net[0..j] + [id] + d.net[(j + 1)..];
    assert id in d.outbox || id in d.inbox;
    assert forall x :: x in deliver(d, j).net ==> x in d.net;
    assert forall x :: x in deliver(d, j).inbox <==> (x in d.inbox || x == id);
  }
}

// spec/delivery/index.md, "An acknowledgement removes the outbox row"
lemma TakeAckIs(d: Delivery, j: int)
  requires 0 <= j < |d.acks|
  ensures takeAck(d, j).outbox == ProofLib.Filter((set_x: int) => !((set_x in [nthOr0_delivery(d.acks, j, 0)])), d.outbox)
  ensures takeAck(d, j).acks == d.acks[0..j] + d.acks[(j + 1)..]
  ensures takeAck(d, j).inbox == d.inbox && takeAck(d, j).net == d.net && takeAck(d, j).made == d.made
  ensures takeAck(d, j).applied == d.applied && takeAck(d, j).emitted == d.emitted
{
}

lemma takeAck_ensures(d: Delivery, j: int)
  ensures (inv(d) ==> canTakeAck(d, j) ==> alwaysAppliedOnce(takeAck(d, j)))
  ensures (inv(d) ==> canTakeAck(d, j) ==> alwaysOnlyEmitted(takeAck(d, j)))
  ensures (inv(d) ==> canTakeAck(d, j) ==> alwaysKeptUntilApplied(takeAck(d, j)))
{
  if inv(d) && canTakeAck(d, j) {
    TakeAckIs(d, j);
    var a := d.acks[j];
    assert nthOr0_delivery(d.acks, j, 0) == a;
    assert a in d.inbox;
    forall x ensures x in takeAck(d, j).outbox <==> (x in d.outbox && x != a) {
      ProofLib.FilterMember((set_x: int) => !((set_x in [nthOr0_delivery(d.acks, j, 0)])), d.outbox, x);
    }
    assert d.acks == d.acks[0..j] + [a] + d.acks[(j + 1)..];
    assert forall x :: x in takeAck(d, j).acks ==> x in d.acks;
  }
}

// spec/delivery/index.md, "A message the receiver cannot apply yet is refused, and stays in the outbox"
lemma refuse_ensures(d: Delivery, j: int)
  ensures (inv(d) ==> canRefuse(d, j) ==> alwaysAppliedOnce(refuse(d, j)))
  ensures (inv(d) ==> canRefuse(d, j) ==> alwaysOnlyEmitted(refuse(d, j)))
  ensures (inv(d) ==> canRefuse(d, j) ==> alwaysKeptUntilApplied(refuse(d, j)))
{
  if inv(d) && canRefuse(d, j) {
    var id := d.net[j];
    assert d.net == d.net[0..j] + [id] + d.net[(j + 1)..];
    assert refuse(d, j).net == d.net[0..j] + d.net[(j + 1)..];
    assert forall x :: x in refuse(d, j).net ==> x in d.net;
  }
}
