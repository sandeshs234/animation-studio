import { relations } from 'drizzle-orm';
import { integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default('Workstation Creator'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const cloudWorkspaces = pgTable('cloud_workspaces', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  category: text('category').notNull(), // production_note | decision_log | research_report | location_pin
  content: text('content').notNull(),
  metadataJson: text('metadata_json').notNull().default('{}'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const usersRelations = relations(users, ({ many }) => ({
  cloudWorkspaces: many(cloudWorkspaces),
}));

export const cloudWorkspacesRelations = relations(cloudWorkspaces, ({ one }) => ({
  author: one(users, {
    fields: [cloudWorkspaces.userId],
    references: [users.id],
  }),
}));
