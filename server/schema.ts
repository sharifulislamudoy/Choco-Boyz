import { sql } from 'drizzle-orm'
import { bigint, boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core'

const touched = () => timestamp('updated_at', { withTimezone: true, precision: 3 }).notNull().default(sql`clock_timestamp()`)

export const players = pgTable('players', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  nickname: text('nickname').notNull().default(''),
  photo: text('photo'),
  jersey: text('jersey').notNull().default(''),
  role: text('role').notNull(),
  batting: text('batting').notNull(),
  bowling: text('bowling').notNull(),
  archived: boolean('archived').notNull().default(false),
  /** Career figures corrected by hand, as differences from the matches. */
  stats: jsonb('stats'),
  deleted: boolean('deleted').notNull().default(false),
  updatedAt: touched(),
}, (t) => [index('players_updated').on(t.updatedAt)])

export const teamNames = pgTable('team_names', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  color: text('color').notNull(),
  usedAt: bigint('used_at', { mode: 'number' }).notNull(),
  updatedAt: touched(),
}, (t) => [index('team_names_updated').on(t.updatedAt)])

export const matches = pgTable('matches', {
  id: uuid('id').primaryKey(),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  status: text('status').$type<'live' | 'finished'>().notNull(),
  setup: jsonb('setup').notNull(),
  /** Device that holds the scoring lock. */
  owner: text('owner').notNull(),
  deleted: boolean('deleted').notNull().default(false),
  updatedAt: touched(),
}, (t) => [index('matches_updated').on(t.updatedAt), index('matches_status').on(t.status)])

export const matchPlayers = pgTable('match_players', {
  matchId: uuid('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
  playerId: uuid('player_id').notNull().references(() => players.id),
  team: integer('team').notNull(),
}, (t) => [primaryKey({ columns: [t.matchId, t.playerId, t.team] }), index('match_players_player').on(t.playerId)])

export const matchEvents = pgTable('match_events', {
  matchId: uuid('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
  seq: integer('seq').notNull(),
  id: text('id').notNull(),
  body: jsonb('body').notNull(),
}, (t) => [primaryKey({ columns: [t.matchId, t.seq] })])

export const moments = pgTable('moments', {
  id: uuid('id').primaryKey(),
  photo: text('photo').notNull(),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  caption: text('caption').notNull().default(''),
  matchId: uuid('match_id').references(() => matches.id, { onDelete: 'set null' }),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  deleted: boolean('deleted').notNull().default(false),
  updatedAt: touched(),
}, (t) => [index('moments_updated').on(t.updatedAt)])

export const momentLikes = pgTable('moment_likes', {
  id: uuid('id').primaryKey(),
  momentId: uuid('moment_id').notNull().references(() => moments.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('moment_likes_moment').on(t.momentId)])

export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: touched(),
}, (t) => [index('settings_updated').on(t.updatedAt)])

export const counters = pgTable('counters', {
  key: text('key').primaryKey(),
  count: bigint('count', { mode: 'number' }).notNull(),
})

export const rateLimits = pgTable('rate_limits', {
  key: text('key').primaryKey(),
  count: integer('count').notNull(),
  resetAt: timestamp('reset_at', { withTimezone: true }).notNull(),
})
