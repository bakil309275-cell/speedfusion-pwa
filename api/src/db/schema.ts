import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  boolean,
  jsonb,
  index,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

// ============================================
// 1. المستخدمون (Users)
// ============================================
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: varchar("email", { length: 255 }).notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    name: varchar("name", { length: 255 }).notNull(),
    role: varchar("role", { length: 20 }).notNull().default("user"), // user | admin
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    emailIdx: index("users_email_idx").on(t.email),
  })
);

// ============================================
// 2. المشاريع / المواقع (Projects)
// ============================================
export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 255 }).notNull(),
    slug: varchar("slug", { length: 255 }).notNull().unique(), // للنطاق الفرعي
    description: text("description"),
    status: varchar("status", { length: 30 }).notNull().default("draft"), // draft | building | live | failed
    deployType: varchar("deploy_type", { length: 30 }).notNull().default("static"), // static | node | compose
    repoUrl: text("repo_url"),
    buildCommand: text("build_command"),
    outputDir: varchar("output_dir", { length: 255 }).default("dist"),
    customDomain: varchar("custom_domain", { length: 255 }),
    envVars: jsonb("env_vars").$type<Record<string, string>>().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    ownerIdx: index("projects_owner_idx").on(t.ownerId),
    slugIdx: index("projects_slug_idx").on(t.slug),
  })
);

// ============================================
// 3. النشرات (Deployments)
// ============================================
export const deployments = pgTable(
  "deployments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    status: varchar("status", { length: 30 }).notNull().default("queued"), // queued | building | success | failed
    commitHash: varchar("commit_hash", { length: 64 }),
    log: text("log"),
    startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => ({
    projectIdx: index("deployments_project_idx").on(t.projectId),
  })
);

// ============================================
// 4. مزودو التخزين (Storage Providers)
// ============================================
export const storageProviders = pgTable("storage_providers", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 100 }).notNull(),
  type: varchar("type", { length: 30 }).notNull(), // s3 | webdav | b2 | r2 | local
  config: jsonb("config").$type<Record<string, unknown>>().notNull(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// ============================================
// 5. العلاقات (Relations)
// ============================================
export const usersRelations = relations(users, ({ many }) => ({
  projects: many(projects),
  storageProviders: many(storageProviders),
}));

export const projectsRelations = relations(projects, ({ one, many }) => ({
  owner: one(users, { fields: [projects.ownerId], references: [users.id] }),
  deployments: many(deployments),
}));

export const deploymentsRelations = relations(deployments, ({ one }) => ({
  project: one(projects, { fields: [deployments.projectId], references: [projects.id] }),
}));

export const storageProvidersRelations = relations(storageProviders, ({ one }) => ({
  owner: one(users, { fields: [storageProviders.ownerId], references: [users.id] }),
}));