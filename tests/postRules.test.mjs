import { test } from "node:test";
import assert from "node:assert/strict";
import { isAbout, matchesPost, spoilerLine, postDate, isLive } from "../lib/postRules.ts";

const film = { titleId: "film", seasonId: null, episodeId: null, franchiseId: "saga" };
const show = { titleId: "show", seasonId: null, episodeId: null, franchiseId: null };
const episode = { titleId: "show", seasonId: "s1", episodeId: "s1e9", franchiseId: null };
const saga = { titleId: null, seasonId: null, episodeId: null, franchiseId: "saga" };

test("a post about an episode shows on its episode, season and show", () => {
  assert.equal(isAbout(episode, { episodeId: "s1e9" }), true);
  assert.equal(isAbout(episode, { seasonId: "s1" }), true);
  assert.equal(isAbout(episode, { titleId: "show" }), true);
});

test("a post about a film shows on its franchise, but not the other way round", () => {
  assert.equal(isAbout(film, { franchiseId: "saga" }), true);
  assert.equal(isAbout(saga, { franchiseId: "saga" }), true);
  assert.equal(isAbout(saga, { titleId: "film" }), false);
});

test("a post about a whole show doesn't show on one episode", () => {
  assert.equal(isAbout(show, { episodeId: "s1e9" }), false);
  assert.equal(isAbout(show, { seasonId: "s1" }), false);
});

test("search needs every word, anywhere in the post's details", () => {
  const fields = ["The self at work", null, "Philosophy", "Severance"];
  assert.equal(matchesPost(fields, "philosophy severance"), true);
  assert.equal(matchesPost(fields, "PHILO"), true);
  assert.equal(matchesPost(fields, "philosophy lost"), false);
  assert.equal(matchesPost(fields, "   "), false);
});

test("the spoiler line names what's spoiled, once each", () => {
  assert.equal(spoilerLine([]), null);
  assert.equal(spoilerLine(["Lost"]), "Spoilers for Lost");
  assert.equal(spoilerLine(["Lost", "Severance"]), "Spoilers for Lost and Severance");
  assert.equal(spoilerLine(["A", "B", "C", "A"]), "Spoilers for A, B and C");
});

test("a scheduled post is dated and live by its schedule", () => {
  const now = new Date("2026-12-28T12:00:00Z");
  const past = { status: "scheduled", publish_at: "2026-12-28T11:00:00Z", published_at: "2026-01-01T00:00:00Z" };
  const future = { ...past, publish_at: "2026-12-29T11:00:00Z" };
  assert.equal(postDate(past), past.publish_at);
  assert.equal(isLive(past, now), true);
  assert.equal(isLive(future, now), false);
});

test("an unpublished post is not live even though it keeps its old date", () => {
  assert.equal(isLive({ status: "draft", publish_at: null, published_at: "2026-01-01T00:00:00Z" }), false);
  assert.equal(isLive({ status: "published", publish_at: null, published_at: "2026-01-01T00:00:00Z" }), true);
});
