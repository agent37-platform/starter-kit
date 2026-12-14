import assert from "node:assert/strict";
import { test } from "node:test";
import { meetLookup, meetOpen, meetSpaceName, pickOpener, teamsLookup, teamsMeeting, teamsOpen, type OpenerAccount } from "./opening.ts";

const meet = { url: "https://meet.google.com/abc-defg-hij", platform: "meet" as const };
const teamsUrl = "https://teams.microsoft.com/l/meetup-join/19%3ameeting_abc%40thread.v2/0?context=%7b%22Tid%22%3a%22x%22%7d";
const teams = { url: teamsUrl, platform: "teams" as const };
const OWNER = "8b081ef6-4792-4def-b2c9-c363a1bf41d5";

test("compte qui ouvre la réunion : celui de l'adresse de l'agenda, sinon le seul de son outil", () => {
  const accounts: OpenerAccount[] = [
    { toolkit: "googlemeet", account: "ca_1", email: "a@x.fr" },
    { toolkit: "googlemeet", account: "ca_2", email: "B@x.fr" },
    { toolkit: "microsoft_teams", account: "ca_3", email: null },
  ];
  assert.equal(pickOpener(accounts, { toolkit: "googlecalendar", email: "b@x.fr" })?.account, "ca_2");
  assert.equal(pickOpener(accounts, { toolkit: "googlecalendar", email: "c@x.fr" }), null);
  assert.equal(pickOpener(accounts, { toolkit: "outlook", email: "c@x.fr" })?.account, "ca_3");
  assert.equal(pickOpener([], { toolkit: "outlook", email: null }), null);
});

test("Meet : l'espace lu par le code de la réunion, puis passé en accès ouvert", () => {
  assert.deepEqual(meetLookup(meet), { slug: "GOOGLEMEET_GET_MEET", args: { space_name: "abc-defg-hij" } });
  assert.equal(meetLookup(teams), null);
  assert.equal(meetSpaceName({ data: JSON.stringify({ name: "spaces/mV63iV9-KxoB", meetingCode: "abc-defg-hij" }) }), "spaces/mV63iV9-KxoB");
  assert.equal(meetSpaceName({ response_data: { name: "spaces/../x" } }), null);
  assert.equal(meetSpaceName("pas du json"), null);
  assert.deepEqual(meetOpen("spaces/mV63iV9-KxoB"), {
    slug: "GOOGLEMEET_UPDATE_SPACE",
    args: { name: "spaces/mV63iV9-KxoB", config: { accessType: "OPEN" }, updateMask: "config.accessType" },
  });
});

test("Teams : la réunion trouvée par son lien, son organisateur, puis plus de salle d'attente", () => {
  const lookup = teamsLookup(teams)!;
  assert.equal(lookup.slug, "MICROSOFT_TEAMS_LIST_ONLINE_MEETINGS");
  assert.equal(lookup.args.filter, `JoinWebUrl eq '${teamsUrl}'`);
  assert.equal(teamsLookup({ url: "https://teams.live.com/meet/123", platform: "teams" }), null);
  assert.equal(teamsLookup(meet), null);
  assert.equal(teamsLookup({ url: "https://teams.microsoft.com/l/meetup-join/a'b", platform: "teams" })!.args.filter, "JoinWebUrl eq 'https://teams.microsoft.com/l/meetup-join/a''b'");
  const item = (joinWebUrl: string, owner: unknown = OWNER) => ({ id: "MSo1N2Y5ZGFjYy03MWJmLTQ3NDMtYjQxMy01M2EdFGkdRWHJlQ", joinWebUrl, participants: { organizer: { identity: { user: { id: owner } } } } });
  const answer = { data: { value: [item("https://teams.microsoft.com/l/meetup-join/autre"), item(teamsUrl.replace("%3a", "%3A"))] } };
  assert.deepEqual(teamsMeeting(answer, teams), { id: "MSo1N2Y5ZGFjYy03MWJmLTQ3NDMtYjQxMy01M2EdFGkdRWHJlQ", owner: OWNER });
  assert.equal(teamsMeeting({ value: [item(teamsUrl, "pas-un-guid")] }, teams), null);
  assert.equal(teamsMeeting({ value: [] }, teams), null);
  assert.deepEqual(teamsOpen({ id: "m1", owner: OWNER }), {
    slug: "MICROSOFT_TEAMS_UPDATE_ONLINE_MEETING",
    args: { user_id: OWNER, online_meeting_id: "m1", lobby_bypass_settings: { scope: "everyone", isDialInBypassEnabled: false } },
  });
});
