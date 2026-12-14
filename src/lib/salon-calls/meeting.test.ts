import assert from "node:assert/strict";
import { test } from "node:test";
import { callMeetingSource, createdMeeting, meetingCreateRequest, meetingDeleteRequest } from "./meeting.ts";

const NOW = Date.UTC(2026, 11, 4, 9, 30);

test("réunion d'un appel : Google Agenda avec Meet, Outlook avec Teams, maintenant, une heure, sans prévenir personne", () => {
  const google = meetingCreateRequest("googlecalendar", NOW, "  Salon   Ventes ");
  assert.equal(google.slug, "GOOGLECALENDAR_CREATE_EVENT");
  assert.deepEqual(google.args, {
    calendar_id: "primary",
    summary: "Salon Ventes",
    start_datetime: "2026-12-04T09:30:00",
    timezone: "UTC",
    event_duration_hour: 1,
    event_duration_minutes: 0,
    create_meeting_room: true,
    send_updates: "none",
  });
  const outlook = meetingCreateRequest("outlook", NOW, "");
  assert.equal(outlook.slug, "OUTLOOK_CALENDAR_CREATE_EVENT");
  assert.deepEqual(outlook.args, {
    user_id: "me",
    subject: "Appel",
    start_datetime: "2026-12-04T09:30:00",
    end_datetime: "2026-12-04T10:30:00",
    time_zone: "UTC",
    is_online_meeting: true,
    online_meeting_provider: "teamsForBusiness",
  });
});

test("réunion créée : le lien Meet ou Teams de l'événement rendu, où que Composio le range", () => {
  assert.deepEqual(createdMeeting("googlecalendar", { response_data: { id: "ev1", summary: "x", hangoutLink: "https://meet.google.com/abc-defg-hij" } }), {
    link: { url: "https://meet.google.com/abc-defg-hij", platform: "meet" },
    eventId: "ev1",
  });
  const viaEntryPoints = { id: "ev2", summary: "x", conferenceData: { entryPoints: [{ entryPointType: "phone", uri: "tel:+33" }, { entryPointType: "video", uri: "https://meet.google.com/xyz-abcd-efg" }] } };
  assert.equal(createdMeeting("googlecalendar", JSON.stringify(viaEntryPoints))?.link.url, "https://meet.google.com/xyz-abcd-efg");
  const teams = "https://teams.microsoft.com/l/meetup-join/19%3ameeting_abc%40thread.v2/0";
  assert.equal(createdMeeting("outlook", { data: { response_data: { id: "ev3", subject: "x", onlineMeeting: { joinUrl: teams } } } })?.link.platform, "teams");
  assert.equal(createdMeeting("googlecalendar", { response_data: { id: "ev4", summary: "x" } }), null);
  assert.equal(createdMeeting("outlook", { response_data: { id: "ev5", subject: "x", onlineMeeting: { joinUrl: "https://evil.example/meet" } } }), null);
  assert.equal(createdMeeting("googlecalendar", "pas du json"), null);
});

test("appel sans Expert entré : l'événement retiré de l'agenda, sans prévenir personne", () => {
  assert.deepEqual(meetingDeleteRequest("googlecalendar", "ev1"), { slug: "GOOGLECALENDAR_DELETE_EVENT", args: { calendar_id: "primary", event_id: "ev1", send_updates: "none" } });
  assert.deepEqual(meetingDeleteRequest("outlook", "AAMk1"), { slug: "OUTLOOK_DELETE_CALENDAR_EVENT", args: { user_id: "me", event_id: "AAMk1" } });
});

test("réunion d'un appel : créée sur l'agenda choisi sans lien, sinon la réunion du lien (Meet ou Teams seulement)", () => {
  assert.deepEqual(callMeetingSource({ account: "ca_1" }), { kind: "create", account: "ca_1" });
  assert.deepEqual(callMeetingSource({ account: "ca_1", link: "  " }), { kind: "create", account: "ca_1" });
  assert.deepEqual(callMeetingSource({ link: null }), { kind: "create", account: undefined });
  assert.deepEqual(callMeetingSource({ account: "ca_1", link: " https://meet.google.com/ABC-defg-hij?authuser=0 " }), {
    kind: "existing",
    link: { url: "https://meet.google.com/abc-defg-hij", platform: "meet" },
  });
  const teams = callMeetingSource({ link: "https://teams.microsoft.com/l/meetup-join/19%3ameeting_x%40thread.v2/0?context=%7b%7d" });
  assert.equal(teams?.kind, "existing");
  assert.equal(teams?.kind === "existing" && teams.link.platform, "teams");
  assert.equal(callMeetingSource({ link: "https://zoom.us/j/123456789" }), null);
  assert.equal(callMeetingSource({ link: "http://meet.google.com/abc-defg-hij" }), null);
  assert.equal(callMeetingSource({ link: "https://meet.google.com.evil.example/abc-defg-hij" }), null);
  assert.equal(callMeetingSource({ link: 42 }), null);
  assert.equal(callMeetingSource({ link: `https://meet.google.com/abc-defg-hij?${"a".repeat(2100)}` }), null);
});
