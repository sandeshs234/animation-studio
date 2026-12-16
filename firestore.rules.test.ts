import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import blueprint from './firebase-blueprint.json';

/**
 * Security Rules Structural & Dirty-Dozen Invariant Verification Suite
 * Validates synchronization between firebase-blueprint.json, firestore.rules,
 * and client payload constraints.
 */
describe('Firestore Security Rules & Blueprint Validation', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const draftRulesPath = path.resolve(process.cwd(), 'DRAFT_firestore.rules');
  const activeRules = fs.existsSync(rulesPath)
    ? fs.readFileSync(rulesPath, 'utf8')
    : fs.readFileSync(draftRulesPath, 'utf8');

  it('enforces default-deny catch-all and rules_version 2', () => {
    expect(activeRules).toContain("rules_version = '2';");
    expect(activeRules).toContain('match /{document=**}');
    expect(activeRules).toContain('allow read, write: if false;');
  });

  it('matches every blueprint collection path with an explicit match block', () => {
    expect(activeRules).toContain('match /users/{userId}/public/profile');
    expect(activeRules).toContain('match /users/{userId}/private/account');
    expect(activeRules).toContain('match /workstationSync/{recordId}');
    expect(activeRules).toContain('match /notes/{noteId}');
    expect(Object.keys(blueprint.firestore).length).toBe(4);
  });

  it('enforces verified email, ID regex hardening, strict timestamps, and terminal locks', () => {
    expect(activeRules).toContain('request.auth.token.email_verified == true');
    expect(activeRules).toContain("id.matches('^[a-zA-Z0-9_\\\\-]+$')");
    expect(activeRules).toContain('request.time');
    expect(activeRules).toContain("existing().status != 'archived'");
    expect(activeRules).toContain("existing().status != 'locked'");
  });

  it('validates all Dirty Dozen adversarial payload invariants statically against rules & blueprint', () => {
    const syncProps = blueprint.entities.WorkstationSyncRecord.properties;
    expect(syncProps.title.maxLength).toBe(160);
    expect(syncProps.summary.maxLength).toBe(1000);
    expect(activeRules).toContain('data.title.size() <= 160');
    expect(activeRules).toContain('data.summary.size() <= 1000');
    expect(activeRules).toContain('data.tags.size() <= 10');
    expect(activeRules).toContain('affectedKeys().hasOnly(');
    expect(activeRules).toContain('incoming().ownerId == existing().ownerId');
    expect(activeRules).toContain('incoming().createdAt == existing().createdAt');
    expect(activeRules).toContain('exists(/databases/$(database)/documents/workstationSync/$(recordId))');
    expect(activeRules).toContain('resource.data.ownerId == request.auth.uid');
  });
});
