import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { cloudWorkspaces, users } from './schema.ts';

export async function getOrCreateUser(uid: string, email: string, displayName?: string) {
  try {
    const safeEmail = email || `${uid}@firebase.local`;
    const safeName = (displayName || safeEmail.split('@')[0] || 'Workstation Creator').slice(0, 80);
    const result = await db
      .insert(users)
      .values({ uid, email: safeEmail, displayName: safeName })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email: safeEmail, displayName: safeName },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function listCloudWorkspacesForUid(uid: string) {
  try {
    return await db
      .select({
        id: cloudWorkspaces.id,
        title: cloudWorkspaces.title,
        category: cloudWorkspaces.category,
        content: cloudWorkspaces.content,
        metadataJson: cloudWorkspaces.metadataJson,
        createdAt: cloudWorkspaces.createdAt,
        updatedAt: cloudWorkspaces.updatedAt,
      })
      .from(cloudWorkspaces)
      .innerJoin(users, eq(cloudWorkspaces.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(cloudWorkspaces.updatedAt));
  } catch (error) {
    console.error('Database query failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function createCloudWorkspaceForUid(
  uid: string,
  email: string,
  displayName: string | undefined,
  payload: {
    title: string;
    category: string;
    content: string;
    metadataJson?: string;
  }
) {
  try {
    const user = await getOrCreateUser(uid, email, displayName);
    const [created] = await db
      .insert(cloudWorkspaces)
      .values({
        userId: user.id,
        title: payload.title.slice(0, 160),
        category: payload.category.slice(0, 64),
        content: payload.content.slice(0, 16000),
        metadataJson: payload.metadataJson || '{}',
      })
      .returning();
    return created;
  } catch (error) {
    console.error('Database insert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteCloudWorkspaceForUid(uid: string, recordId: number) {
  try {
    const [user] = await db.select({ id: users.id }).from(users).where(eq(users.uid, uid));
    if (!user) return false;
    const deleted = await db
      .delete(cloudWorkspaces)
      .where(and(eq(cloudWorkspaces.id, recordId), eq(cloudWorkspaces.userId, user.id)))
      .returning({ id: cloudWorkspaces.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database delete failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
