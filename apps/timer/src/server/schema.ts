// The timer's Postgres schema (Supabase in production), for Drizzle.
//
// better-auth's tables (user, session, account, verification) hold sign-in
// state. The timer's own tables mirror the records each device keeps in
// IndexedDB (see @bengottschalk/timer-core), keyed by user and record id.
// Times are milliseconds since 1970 as bigints, exactly as devices write them.
//
// Every table has row-level security switched on with no policies, so
// nothing is reachable through Supabase's public APIs; only the server,
// connecting as the database owner, reads and writes them.

import { sql } from "drizzle-orm";
import { bigint, boolean, index, integer, jsonb, pgSequence, pgTable, primaryKey, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import type { CompetitionAttempt, FmcRecord, MultiBlindResult, TimingMethod } from "@bengottschalk/timer-core/solve";

// ---------------------------------------------------------------------------
// better-auth

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  /** The person's WCA ID, like 2016GOTT01; null until they've competed. */
  wcaId: text("wca_id"),
  /** The person's IANA time zone, as their browser last reported it; used for calendar dates when no browser is asking (the daily job). */
  timeZone: text("time_zone"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}).enableRLS();

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
}, (t) => [index("session_user_id_idx").on(t.userId)]).enableRLS();

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (t) => [index("account_user_id_idx").on(t.userId)]).enableRLS();

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (t) => [index("verification_identifier_idx").on(t.identifier)]).enableRLS();

// ---------------------------------------------------------------------------
// The timer

/**
 * Every write to a timer table takes the next number from this sequence, so
 * a device can ask for "everything changed since cursor N".
 */
export const syncSeq = pgSequence("sync_seq");

const ms = (name: string) => bigint(name, { mode: "number" });
const changeCursor = () => ms("seq").notNull().default(sql`nextval('sync_seq')`);
const owner = () => text("user_id").notNull().references(() => user.id, { onDelete: "cascade" });

export const timerSession = pgTable("timer_session", {
  userId: owner(),
  id: text("id").notNull(),
  eventId: text("event_id").notNull(),
  parentId: text("parent_id"),
  name: text("name").notNull(),
  goal: integer("goal"),
  status: text("status", { enum: ["active", "merged", "discarded"] }).notNull(),
  createdAt: ms("created_at").notNull(),
  updatedAt: ms("updated_at").notNull(),
  mergedAt: ms("merged_at"),
  deletedAt: ms("deleted_at"),
  seq: changeCursor(),
}, (t) => [primaryKey({ columns: [t.userId, t.id] }), index("timer_session_user_seq_idx").on(t.userId, t.seq)]).enableRLS();

export const solve = pgTable("solve", {
  userId: owner(),
  id: text("id").notNull(),
  eventId: text("event_id").notNull(),
  sessionId: text("session_id").notNull(),
  timeMs: integer("time_ms").notNull(),
  penalty: text("penalty", { enum: ["none", "+2", "dnf"] }).notNull(),
  scramble: text("scramble").notNull(),
  comment: text("comment").notNull(),
  startedAt: ms("started_at").notNull(),
  endedAt: ms("ended_at"),
  source: text("source", { enum: ["home", "competition"] }).notNull(),
  competition: jsonb("competition").$type<CompetitionAttempt>(),
  memoMs: integer("memo_ms"),
  fmc: jsonb("fmc").$type<FmcRecord>(),
  multi: jsonb("multi").$type<MultiBlindResult>(),
  entry: text("entry", { enum: ["timer", "typed", "stackmat", "import"] }).notNull(),
  /** How the time was taken (keyboard, touch, typed, …); null for solves saved before it was recorded. Not an enum, so new hardware needs no migration. */
  timing: text("timing").$type<TimingMethod>(),
  createdAt: ms("created_at").notNull(),
  updatedAt: ms("updated_at").notNull(),
  deletedAt: ms("deleted_at"),
  seq: changeCursor(),
}, (t) => [primaryKey({ columns: [t.userId, t.id] }), index("solve_user_seq_idx").on(t.userId, t.seq)]).enableRLS();

export const sotdMark = pgTable("sotd_mark", {
  userId: owner(),
  /** Each event has its own Solve of the Day: the marked solve's event. */
  eventId: text("event_id").notNull(),
  /** The local calendar day, YYYY-MM-DD. */
  date: text("date").notNull(),
  solveId: text("solve_id").notNull(),
  updatedAt: ms("updated_at").notNull(),
  deletedAt: ms("deleted_at"),
  seq: changeCursor(),
}, (t) => [primaryKey({ columns: [t.userId, t.eventId, t.date] }), index("sotd_mark_user_seq_idx").on(t.userId, t.seq)]).enableRLS();

// ---------------------------------------------------------------------------
// WCA data, fetched by the server and kept here so the WCA API is asked as
// little as possible (see src/server/wca.ts). All of it is public WCA data.

/** A competition's WCIF, reduced to the schedule and competitors' assignments; null when the WCA has none. */
export const wcaCompetition = pgTable("wca_competition", {
  id: text("id").primaryKey(),
  wcif: jsonb("wcif").$type<unknown>(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull(),
}).enableRLS();

/** A WCA ID's official results and competitions. */
export const wcaPerson = pgTable("wca_person", {
  wcaId: text("wca_id").primaryKey(),
  results: jsonb("results").$type<unknown>(),
  resultsFetchedAt: timestamp("results_fetched_at", { withTimezone: true }),
  /** Ongoing and upcoming competitions, plus ones that ended in the last 30 days. */
  competitions: jsonb("competitions").$type<unknown>(),
  competitionsFetchedAt: timestamp("competitions_fetched_at", { withTimezone: true }),
}).enableRLS();

/** A competition's published scrambles. */
export const wcaScrambles = pgTable("wca_scrambles", {
  competitionId: text("competition_id").primaryKey(),
  scrambles: jsonb("scrambles").$type<unknown>().notNull(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull(),
}).enableRLS();

/**
 * A competition as captured from WCA Live (the main source for schedules,
 * groups and when results were entered). WCA Live keeps competitions for only
 * about three months, so each is captured while it's on and once more after
 * it ends (`final`), then kept. `liveId` is null when WCA Live doesn't have it.
 */
export const wcaLiveCompetition = pgTable("wca_live_competition", {
  competitionId: text("competition_id").primaryKey(),
  liveId: text("live_id"),
  /** WcaLiveSchedule (timer-core): times in milliseconds since 1970. */
  schedule: jsonb("schedule").$type<unknown>(),
  /** Competitors' groups, by WCA ID. */
  assignments: jsonb("assignments").$type<unknown>(),
  /** When each competitor's results were entered, by WCA ID and round. */
  enteredAt: jsonb("entered_at").$type<unknown>(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull(),
  final: boolean("final").notNull().default(false),
}).enableRLS();

// ---------------------------------------------------------------------------
// Signing in to the MCP server (mcp.bengottschalk.com) with a timer account.
//
// The timer is the OAuth authorization server that Claude (or any MCP client)
// signs in with, through better-auth's MCP and OAuth provider plugins (see
// src/lib/auth.ts). These are those plugins' tables, as `npx auth generate`
// writes them, with each column nullable where the plugin's own field is
// optional. Keys must keep better-auth's model names.

/** Keys that sign access tokens (the JWT plugin); the MCP server checks tokens against the public halves at /api/auth/jwks. */
export const jwks = pgTable("jwks", {
  id: text("id").primaryKey(),
  publicKey: text("public_key").notNull(),
  privateKey: text("private_key").notNull(),
  createdAt: timestamp("created_at").notNull(),
  expiresAt: timestamp("expires_at"),
  alg: text("alg"),
  crv: text("crv"),
}).enableRLS();

/** Apps that can ask to sign in, like Claude, found from their Client ID Metadata Documents. */
export const oauthClient = pgTable("oauth_client", {
  id: text("id").primaryKey(),
  clientId: text("client_id").notNull().unique(),
  clientSecret: text("client_secret"),
  clientDiscoveryId: text("client_discovery_id"),
  disabled: boolean("disabled").default(false),
  skipConsent: boolean("skip_consent"),
  enableEndSession: boolean("enable_end_session"),
  subjectType: text("subject_type"),
  scopes: text("scopes").array(),
  clientCredentialsScopes: text("client_credentials_scopes").array().default([]),
  userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at"),
  updatedAt: timestamp("updated_at"),
  name: text("name"),
  uri: text("uri"),
  icon: text("icon"),
  contacts: text("contacts").array(),
  tos: text("tos"),
  policy: text("policy"),
  softwareId: text("software_id"),
  softwareVersion: text("software_version"),
  softwareStatement: text("software_statement"),
  redirectUris: text("redirect_uris").array().notNull(),
  postLogoutRedirectUris: text("post_logout_redirect_uris").array(),
  backchannelLogoutUri: text("backchannel_logout_uri"),
  backchannelLogoutSessionRequired: boolean("backchannel_logout_session_required"),
  tokenEndpointAuthMethod: text("token_endpoint_auth_method"),
  applicationType: text("application_type"),
  jwks: text("jwks"),
  jwksUri: text("jwks_uri"),
  grantTypes: text("grant_types").array(),
  responseTypes: text("response_types").array(),
  requirePKCE: boolean("require_pkce"),
  dpopBoundAccessTokens: boolean("dpop_bound_access_tokens").default(false),
  referenceId: text("reference_id"),
  metadata: jsonb("metadata"),
}, (t) => [index("oauth_client_user_id_idx").on(t.userId)]).enableRLS();

/** APIs tokens can be issued for: the MCP server. */
export const oauthResource = pgTable("oauth_resource", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull().unique(),
  name: text("name").notNull(),
  accessTokenTtl: integer("access_token_ttl"),
  refreshTokenTtl: integer("refresh_token_ttl"),
  signingAlgorithm: text("signing_algorithm"),
  signingKeyId: text("signing_key_id"),
  allowedScopes: text("allowed_scopes").array(),
  customClaims: jsonb("custom_claims"),
  dpopBoundAccessTokensRequired: boolean("dpop_bound_access_tokens_required").default(false),
  disabled: boolean("disabled").default(false),
  createdAt: timestamp("created_at"),
  updatedAt: timestamp("updated_at"),
  policyVersion: integer("policy_version").default(1),
  metadata: jsonb("metadata"),
}).enableRLS();

export const oauthClientResource = pgTable("oauth_client_resource", {
  id: text("id").primaryKey(),
  clientId: text("client_id").notNull().references(() => oauthClient.clientId, { onDelete: "cascade" }),
  resourceId: text("resource_id").notNull().references(() => oauthResource.identifier, { onDelete: "cascade" }),
  metadata: jsonb("metadata"),
  createdAt: timestamp("created_at"),
}, (t) => [
  uniqueIndex("oauth_client_resource_client_resource_uidx").on(t.clientId, t.resourceId),
  index("oauth_client_resource_resource_id_idx").on(t.resourceId),
]).enableRLS();

export const oauthRefreshToken = pgTable("oauth_refresh_token", {
  id: text("id").primaryKey(),
  token: text("token").notNull().unique(),
  clientId: text("client_id").notNull().references(() => oauthClient.clientId, { onDelete: "cascade" }),
  sessionId: text("session_id").references(() => session.id, { onDelete: "set null" }),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  referenceId: text("reference_id"),
  authorizationCodeId: text("authorization_code_id"),
  resources: text("resources").array(),
  requestedUserInfoClaims: text("requested_user_info_claims").array(),
  expiresAt: timestamp("expires_at"),
  createdAt: timestamp("created_at"),
  revoked: timestamp("revoked"),
  rotatedAt: timestamp("rotated_at"),
  rotationReplayResponse: text("rotation_replay_response"),
  rotationReplayExpiresAt: timestamp("rotation_replay_expires_at"),
  authTime: timestamp("auth_time"),
  confirmation: jsonb("confirmation"),
  scopes: text("scopes").array().notNull(),
}, (t) => [
  index("oauth_refresh_token_client_id_idx").on(t.clientId),
  index("oauth_refresh_token_session_id_idx").on(t.sessionId),
  index("oauth_refresh_token_user_id_idx").on(t.userId),
  index("oauth_refresh_token_authorization_code_id_idx").on(t.authorizationCodeId),
]).enableRLS();

export const oauthAccessToken = pgTable("oauth_access_token", {
  id: text("id").primaryKey(),
  token: text("token").unique(),
  clientId: text("client_id").notNull().references(() => oauthClient.clientId, { onDelete: "cascade" }),
  sessionId: text("session_id").references(() => session.id, { onDelete: "set null" }),
  userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
  referenceId: text("reference_id"),
  authorizationCodeId: text("authorization_code_id"),
  resources: text("resources").array(),
  requestedUserInfoClaims: text("requested_user_info_claims").array(),
  refreshId: text("refresh_id").references(() => oauthRefreshToken.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at"),
  createdAt: timestamp("created_at"),
  revoked: timestamp("revoked"),
  confirmation: jsonb("confirmation"),
  scopes: text("scopes").array().notNull(),
}, (t) => [
  index("oauth_access_token_client_id_idx").on(t.clientId),
  index("oauth_access_token_session_id_idx").on(t.sessionId),
  index("oauth_access_token_user_id_idx").on(t.userId),
  index("oauth_access_token_authorization_code_id_idx").on(t.authorizationCodeId),
  index("oauth_access_token_refresh_id_idx").on(t.refreshId),
]).enableRLS();

/** What each person allowed each app, so they're asked once. */
export const oauthConsent = pgTable("oauth_consent", {
  id: text("id").primaryKey(),
  clientId: text("client_id").notNull().references(() => oauthClient.clientId, { onDelete: "cascade" }),
  userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
  referenceId: text("reference_id"),
  resources: text("resources").array(),
  requestedUserInfoClaims: text("requested_user_info_claims").array(),
  scopes: text("scopes").array().notNull(),
  createdAt: timestamp("created_at"),
  updatedAt: timestamp("updated_at"),
}, (t) => [index("oauth_consent_client_id_idx").on(t.clientId), index("oauth_consent_user_id_idx").on(t.userId)]).enableRLS();

export const oauthClientAssertion = pgTable("oauth_client_assertion", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
}).enableRLS();

export const schema = { user, session, account, verification, timerSession, solve, sotdMark, syncSeq, wcaCompetition, wcaPerson, wcaScrambles, wcaLiveCompetition,
  jwks, oauthClient, oauthResource, oauthClientResource, oauthRefreshToken, oauthAccessToken, oauthConsent, oauthClientAssertion };
