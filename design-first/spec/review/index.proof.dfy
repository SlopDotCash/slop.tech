// spec/review/index.md, "The owner invites a person or a team to view either part or to edit the design; someone who can edit invites only viewers"
lemma InviteMembers(s: Sharing, part: Part, grantee: string, can: Can, link: string, by_: Sender)
  ensures forall g :: g in shareOf(invite(s, part, grantee, can, link, by_), part).viewers <==> (if can.CanEdit? then g in shareOf(s, part).viewers && g != grantee else g in shareOf(s, part).viewers || g == grantee)
  ensures forall g :: g in shareOf(invite(s, part, grantee, can, link, by_), part).editors <==> (if can.CanEdit? then g in shareOf(s, part).editors || g == grantee else g in shareOf(s, part).editors && g != grantee)
  ensures part.Design? ==> invite(s, part, grantee, can, link, by_).preview == s.preview
  ensures part.AppPreview? ==> invite(s, part, grantee, can, link, by_).design == s.design
{
  var p := shareOf(s, part);
  forall g
    ensures g in ProofLib.Filter((set_x: string) => !((set_x in [grantee])), p.viewers) <==> g in p.viewers && g != grantee
    ensures g in ProofLib.Filter((set_x: string) => !((set_x in [grantee])), p.editors) <==> g in p.editors && g != grantee
    ensures g in ProofLib.Filter((set_x: string) => !((set_x in p.viewers)), [grantee]) <==> g == grantee && g !in p.viewers
    ensures g in ProofLib.Filter((set_x: string) => !((set_x in p.editors)), [grantee]) <==> g == grantee && g !in p.editors
  {
    ProofLib.FilterMember((set_x: string) => !((set_x in [grantee])), p.viewers, g);
    ProofLib.FilterMember((set_x: string) => !((set_x in [grantee])), p.editors, g);
    ProofLib.FilterMember((set_x: string) => !((set_x in p.viewers)), [grantee], g);
    ProofLib.FilterMember((set_x: string) => !((set_x in p.editors)), [grantee], g);
  }
  if can.CanEdit? {
    assert shareOf(invite(s, part, grantee, can, link, by_), part).viewers == ProofLib.Filter((set_x: string) => !((set_x in [grantee])), p.viewers);
    assert shareOf(invite(s, part, grantee, can, link, by_), part).editors == p.editors + ProofLib.Filter((set_x: string) => !((set_x in p.editors)), [grantee]);
  } else {
    assert shareOf(invite(s, part, grantee, can, link, by_), part).viewers == p.viewers + ProofLib.Filter((set_x: string) => !((set_x in p.viewers)), [grantee]);
    assert shareOf(invite(s, part, grantee, can, link, by_), part).editors == ProofLib.Filter((set_x: string) => !((set_x in [grantee])), p.editors);
  }
}

// spec/review/index.md, "The owner removes anyone invited; someone who can edit removes only viewers"
lemma UninviteMembers(s: Sharing, part: Part, grantee: string, by_: Sender)
  ensures forall g :: g in shareOf(uninvite(s, part, grantee, by_), part).viewers <==> g in shareOf(s, part).viewers && g != grantee
  ensures forall g :: g in shareOf(uninvite(s, part, grantee, by_), part).editors <==> g in shareOf(s, part).editors && g != grantee
  ensures part.Design? ==> uninvite(s, part, grantee, by_).preview == s.preview
  ensures part.AppPreview? ==> uninvite(s, part, grantee, by_).design == s.design
{
  var p := shareOf(s, part);
  forall g
    ensures g in ProofLib.Filter((set_x: string) => !((set_x in [grantee])), p.viewers) <==> g in p.viewers && g != grantee
    ensures g in ProofLib.Filter((set_x: string) => !((set_x in [grantee])), p.editors) <==> g in p.editors && g != grantee
  {
    ProofLib.FilterMember((set_x: string) => !((set_x in [grantee])), p.viewers, g);
    ProofLib.FilterMember((set_x: string) => !((set_x in [grantee])), p.editors, g);
  }
  assert shareOf(uninvite(s, part, grantee, by_), part).viewers == ProofLib.Filter((set_x: string) => !((set_x in [grantee])), p.viewers);
  assert shareOf(uninvite(s, part, grantee, by_), part).editors == ProofLib.Filter((set_x: string) => !((set_x in [grantee])), p.editors);
}

// spec/review/index.md, "The owner invites a person or a team to view either part or to edit the design; someone who can edit invites only viewers"
lemma invite_ensures(s: Sharing, part: Part, grantee: string, can: Can, link: string, by_: Sender)
  ensures (inv(s) ==> canInvite(s, part, grantee, can, link, by_) ==> alwaysAnyoneHasALink(invite(s, part, grantee, can, link, by_)))
  ensures (inv(s) ==> canInvite(s, part, grantee, can, link, by_) ==> alwaysOneAccessEach(invite(s, part, grantee, can, link, by_)))
  ensures (inv(s) ==> canInvite(s, part, grantee, can, link, by_) ==> alwaysNobodyEditsThePreviewAlone(invite(s, part, grantee, can, link, by_)))
  ensures (inv(s) ==> canInvite(s, part, grantee, can, link, by_) ==> stepOnePartAtATime(s, invite(s, part, grantee, can, link, by_)))
  ensures (inv(s) ==> canInvite(s, part, grantee, can, link, by_) ==> stepALinkStays(s, invite(s, part, grantee, can, link, by_)))
  ensures (inv(s) ==> canInvite(s, part, grantee, can, link, by_) ==> stepReportsAreKept(s, invite(s, part, grantee, can, link, by_)))
{
  if inv(s) && canInvite(s, part, grantee, can, link, by_) {
    InviteMembers(s, part, grantee, can, link, by_);
  }
}

// spec/review/index.md, "The owner invites a person or a team to view either part or to edit the design; someone who can edit invites only viewers"
lemma inviteViewer_ensures(s: Sharing, part: Part, grantee: string, link: string, by_: Sender)
  ensures (inv(s) ==> canInviteViewer(s, part, grantee, link, by_) ==> alwaysAnyoneHasALink(inviteViewer(s, part, grantee, link, by_)))
  ensures (inv(s) ==> canInviteViewer(s, part, grantee, link, by_) ==> alwaysOneAccessEach(inviteViewer(s, part, grantee, link, by_)))
  ensures (inv(s) ==> canInviteViewer(s, part, grantee, link, by_) ==> alwaysNobodyEditsThePreviewAlone(inviteViewer(s, part, grantee, link, by_)))
  ensures (inv(s) ==> canInviteViewer(s, part, grantee, link, by_) ==> stepOnePartAtATime(s, inviteViewer(s, part, grantee, link, by_)))
  ensures (inv(s) ==> canInviteViewer(s, part, grantee, link, by_) ==> stepALinkStays(s, inviteViewer(s, part, grantee, link, by_)))
  ensures (inv(s) ==> canInviteViewer(s, part, grantee, link, by_) ==> stepReportsAreKept(s, inviteViewer(s, part, grantee, link, by_)))
{
  if inv(s) && canInviteViewer(s, part, grantee, link, by_) {
    InviteMembers(s, part, grantee, CanView, link, by_);
  }
}

// spec/review/index.md, "The owner removes anyone invited; someone who can edit removes only viewers"
lemma uninvite_ensures(s: Sharing, part: Part, grantee: string, by_: Sender)
  ensures (inv(s) ==> canUninvite(s, part, grantee, by_) ==> alwaysAnyoneHasALink(uninvite(s, part, grantee, by_)))
  ensures (inv(s) ==> canUninvite(s, part, grantee, by_) ==> alwaysOneAccessEach(uninvite(s, part, grantee, by_)))
  ensures (inv(s) ==> canUninvite(s, part, grantee, by_) ==> alwaysNobodyEditsThePreviewAlone(uninvite(s, part, grantee, by_)))
  ensures (inv(s) ==> canUninvite(s, part, grantee, by_) ==> stepOnePartAtATime(s, uninvite(s, part, grantee, by_)))
  ensures (inv(s) ==> canUninvite(s, part, grantee, by_) ==> stepALinkStays(s, uninvite(s, part, grantee, by_)))
  ensures (inv(s) ==> canUninvite(s, part, grantee, by_) ==> stepReportsAreKept(s, uninvite(s, part, grantee, by_)))
{
  if inv(s) && canUninvite(s, part, grantee, by_) {
    UninviteMembers(s, part, grantee, by_);
  }
}

// spec/review/index.md, "The owner removes anyone invited; someone who can edit removes only viewers"
lemma uninviteViewer_ensures(s: Sharing, part: Part, grantee: string, by_: Sender)
  ensures (inv(s) ==> canUninviteViewer(s, part, grantee, by_) ==> alwaysAnyoneHasALink(uninviteViewer(s, part, grantee, by_)))
  ensures (inv(s) ==> canUninviteViewer(s, part, grantee, by_) ==> alwaysOneAccessEach(uninviteViewer(s, part, grantee, by_)))
  ensures (inv(s) ==> canUninviteViewer(s, part, grantee, by_) ==> alwaysNobodyEditsThePreviewAlone(uninviteViewer(s, part, grantee, by_)))
  ensures (inv(s) ==> canUninviteViewer(s, part, grantee, by_) ==> stepOnePartAtATime(s, uninviteViewer(s, part, grantee, by_)))
  ensures (inv(s) ==> canUninviteViewer(s, part, grantee, by_) ==> stepALinkStays(s, uninviteViewer(s, part, grantee, by_)))
  ensures (inv(s) ==> canUninviteViewer(s, part, grantee, by_) ==> stepReportsAreKept(s, uninviteViewer(s, part, grantee, by_)))
{
  if inv(s) && canUninviteViewer(s, part, grantee, by_) {
    UninviteMembers(s, part, grantee, by_);
  }
}
