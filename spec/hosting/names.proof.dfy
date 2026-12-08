// spec/hosting/names.md, "A name belongs to at most one app, an app has at most one name, and a reserved name belongs to none"
lemma NamesRuleByLib(n: Names)
  ensures alwaysANameIsOneAppsAlone(n) == !((exists c :: c in n.claims && !(((((|ProofLib.Filter((d: Claim) => (d.name == c.name), n.claims)| == 1) && (|ProofLib.Filter((d: Claim) => (d.project == c.project), n.claims)| == 1)) && !((c.name in n.reserved))) && (c.project != "")))))
{
}

// spec/hosting/names.md, "A name belongs to at most one app, an app has at most one name, and a reserved name belongs to none"
lemma NamesDistinctMeansRule(n: Names)
  requires ProofLib.DistinctBy(n.claims, (c: Claim) => c.name)
  requires ProofLib.DistinctBy(n.claims, (c: Claim) => c.project)
  requires forall c :: c in n.claims ==> c.name !in n.reserved && c.project != ""
  ensures alwaysANameIsOneAppsAlone(n)
{
  NamesRuleByLib(n);
  forall c | c in n.claims
    ensures |ProofLib.Filter((d: Claim) => (d.name == c.name), n.claims)| == 1
    ensures |ProofLib.Filter((d: Claim) => (d.project == c.project), n.claims)| == 1
  {
    var i :| 0 <= i < |n.claims| && n.claims[i] == c;
    ProofLib.FilterOne((d: Claim) => (d.name == c.name), n.claims, i);
    ProofLib.FilterOne((d: Claim) => (d.project == c.project), n.claims, i);
  }
}

// spec/hosting/names.md, "A name belongs to at most one app, an app has at most one name, and a reserved name belongs to none"
lemma NamesRuleMeansDistinct(n: Names)
  requires alwaysANameIsOneAppsAlone(n)
  ensures ProofLib.DistinctBy(n.claims, (c: Claim) => c.name)
  ensures ProofLib.DistinctBy(n.claims, (c: Claim) => c.project)
  ensures forall c :: c in n.claims ==> c.name !in n.reserved && c.project != ""
{
  NamesRuleByLib(n);
  forall i, j | 0 <= i < |n.claims| && 0 <= j < |n.claims| && i != j
    ensures n.claims[i].name != n.claims[j].name && n.claims[i].project != n.claims[j].project
  {
    var c := n.claims[i];
    assert c in n.claims;
    if n.claims[j].name == c.name {
      ProofLib.FilterTwo((d: Claim) => (d.name == c.name), n.claims, i, j);
    }
    if n.claims[j].project == c.project {
      ProofLib.FilterTwo((d: Claim) => (d.project == c.project), n.claims, i, j);
    }
  }
}

// spec/hosting/names.md, "Renaming an app gives it a free name and lets its old one go"
lemma NamesKeptByLib(n: Names, project: string)
  ensures forall name: string, by_: Sender :: rename(n, name, project, by_).claims == ProofLib.Filter((c: Claim) => (c.project != project), n.claims) + [Claim(name, project)]
  ensures forall by_: Sender :: release(n, project, by_).claims == ProofLib.Filter((c: Claim) => (c.project != project), n.claims)
{
}

// spec/hosting/names.md, "Renaming an app gives it a free name and lets its old one go"
lemma NamesKeptStayApart(n: Names, project: string)
  requires alwaysANameIsOneAppsAlone(n)
  ensures ProofLib.DistinctBy(ProofLib.Filter((c: Claim) => (c.project != project), n.claims), (c: Claim) => c.name)
  ensures ProofLib.DistinctBy(ProofLib.Filter((c: Claim) => (c.project != project), n.claims), (c: Claim) => c.project)
  ensures forall c :: c in ProofLib.Filter((c: Claim) => (c.project != project), n.claims) ==> c in n.claims && c.project != project
{
  NamesRuleMeansDistinct(n);
  ProofLib.FilterKeepsDistinctBy((c: Claim) => (c.project != project), n.claims, (c: Claim) => c.name);
  ProofLib.FilterKeepsDistinctBy((c: Claim) => (c.project != project), n.claims, (c: Claim) => c.project);
  forall c | c in ProofLib.Filter((c: Claim) => (c.project != project), n.claims)
    ensures c in n.claims && c.project != project
  {
    ProofLib.FilterMember((c: Claim) => (c.project != project), n.claims, c);
  }
}

// spec/hosting/names.md, "A project claims one free name"
lemma claim_ensures(n: Names, name: string, project: string, by_: Sender)
  ensures (inv(n) ==> canClaim(n, name, project, by_) ==> alwaysANameIsOneAppsAlone(claim(n, name, project, by_)))
{
  if inv(n) && canClaim(n, name, project, by_) && !holds(n, project) {
    NamesRuleMeansDistinct(n);
    var x := Claim(name, project);
    var after := claim(n, name, project, by_);
    assert after.claims == n.claims + [x];
    assert forall c :: c in n.claims ==> c.name != name && c.project != project;
    ProofLib.DistinctByConcat(n.claims, [x], (c: Claim) => c.name);
    ProofLib.DistinctByConcat(n.claims, [x], (c: Claim) => c.project);
    NamesDistinctMeansRule(after);
  }
}

// spec/hosting/names.md, "Renaming an app gives it a free name and lets its old one go"
lemma rename_ensures(n: Names, name: string, project: string, by_: Sender)
  ensures (inv(n) ==> canRename(n, name, project, by_) ==> alwaysANameIsOneAppsAlone(rename(n, name, project, by_)))
{
  if inv(n) && canRename(n, name, project, by_) {
    NamesKeptByLib(n, project);
    NamesKeptStayApart(n, project);
    var kept := ProofLib.Filter((c: Claim) => (c.project != project), n.claims);
    var x := Claim(name, project);
    var after := rename(n, name, project, by_);
    assert after.claims == kept + [x];
    assert forall c :: c in kept ==> c.name != name && c.project != project;
    ProofLib.DistinctByConcat(kept, [x], (c: Claim) => c.name);
    ProofLib.DistinctByConcat(kept, [x], (c: Claim) => c.project);
    NamesRuleMeansDistinct(n);
    NamesDistinctMeansRule(after);
  }
}

// spec/hosting/names.md, "A deleted project's name is released"
lemma release_ensures(n: Names, project: string, by_: Sender)
  ensures (inv(n) ==> canRelease(n, project, by_) ==> alwaysANameIsOneAppsAlone(release(n, project, by_)))
{
  if inv(n) && canRelease(n, project, by_) {
    NamesKeptByLib(n, project);
    NamesKeptStayApart(n, project);
    NamesRuleMeansDistinct(n);
    var after := release(n, project, by_);
    NamesDistinctMeansRule(after);
  }
}

// spec/hosting/names.md, "Staff reserve a name nobody holds, and let a reserved name go"
lemma unreserve_ensures(n: Names, name: string, by_: Sender)
  ensures (inv(n) ==> canUnreserve(n, name, by_) ==> alwaysANameIsOneAppsAlone(unreserve(n, name, by_)))
{
  if inv(n) && canUnreserve(n, name, by_) {
    NamesRuleMeansDistinct(n);
    var after := unreserve(n, name, by_);
    assert after.reserved == ProofLib.Filter((r: string) => (r != name), n.reserved);
    forall c | c in after.claims
      ensures c.name !in after.reserved
    {
      ProofLib.FilterMember((r: string) => (r != name), n.reserved, c.name);
    }
    NamesDistinctMeansRule(after);
  }
}
