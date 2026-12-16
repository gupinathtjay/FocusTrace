import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { prisma } from './db';

const INITIAL_ADMIN_EMAIL = (process.env.INITIAL_ADMIN_EMAIL || 'gupinath.eh@gmail.com').toLowerCase();

// In-memory HMAC signing secret for local preview/test bearer tokens (never written to disk)
const PREVIEW_TOKEN_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

let firebaseInitialized = false;
function ensureFirebaseAdmin() {
  if (firebaseInitialized) return true;
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return false;
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    if (!raw.projectId || raw.projectId === 'remixed-project-id') return false;

    if (!getApps().length) {
      initializeApp({ projectId: raw.projectId });
    } else {
      getApp();
    }
    firebaseInitialized = true;
    return true;
  } catch {
    return false;
  }
}

export interface AuthenticatedUser {
  id: string;
  firebaseUid: string;
  email: string;
  role: 'USER' | 'ADMIN';
  status: string;
  isDemoAccount: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export function issuePreviewToken(payload: {
  uid: string;
  email: string;
  name?: string;
}): string {
  const body = Buffer.from(
    JSON.stringify({
      uid: payload.uid,
      email: payload.email.toLowerCase(),
      name: payload.name || payload.email.split('@')[0],
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
      preview: true,
    })
  ).toString('base64url');

  const sig = crypto
    .createHmac('sha256', PREVIEW_TOKEN_SECRET)
    .update(body)
    .digest('base64url');
  return `ft_prev_${body}.${sig}`;
}

export function verifyPreviewToken(token: string): { uid: string; email: string; name?: string } | null {
  if (!token.startsWith('ft_prev_')) return null;
  const raw = token.slice('ft_prev_'.length);
  const parts = raw.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = crypto
    .createHmac('sha256', PREVIEW_TOKEN_SECRET)
    .update(body)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf-8'));
    if (!parsed.exp || Date.now() > parsed.exp || !parsed.uid || !parsed.email) {
      return null;
    }
    return { uid: String(parsed.uid), email: String(parsed.email), name: parsed.name };
  } catch {
    return null;
  }
}

export async function verifyBearerToken(token: string): Promise<{
  uid: string;
  email: string;
  name?: string;
  picture?: string;
  emailVerified: boolean;
  isPreview: boolean;
} | null> {
  if (!token) return null;

  // 1. Check local preview token (used for automated Playwright/API testing & local preview mode)
  if (token.startsWith('ft_prev_')) {
    const verified = verifyPreviewToken(token);
    if (!verified) return null;
    return { ...verified, emailVerified: true, isPreview: true };
  }

  // 2. Verify genuine Firebase ID Token (verifyIdToken requires no IAM on Starter Tier!)
  if (!ensureFirebaseAdmin()) return null;
  try {
    const decoded = await getAuth().verifyIdToken(token);
    if (!decoded.uid || !decoded.email) return null;
    return {
      uid: decoded.uid,
      email: decoded.email.toLowerCase(),
      name: decoded.name || decoded.email.split('@')[0],
      picture: decoded.picture,
      emailVerified: Boolean(decoded.email_verified),
      isPreview: false,
    };
  } catch {
    return null;
  }
}

export async function upsertUserFromVerifiedIdentity(identity: {
  uid: string;
  email: string;
  name?: string;
  picture?: string;
  isPreview?: boolean;
}) {
  const emailLower = identity.email.toLowerCase();
  const isInitialAdmin = emailLower === INITIAL_ADMIN_EMAIL;

  let user = await prisma.user.findUnique({
    where: { firebaseUid: identity.uid },
    include: { profile: true, settings: true, interventionSettings: true },
  });

  if (!user) {
    // Check if email exists under another uid (e.g. migrating preview to firebase)
    const byEmail = await prisma.user.findUnique({
      where: { email: emailLower },
      include: { profile: true, settings: true, interventionSettings: true },
    });
    if (byEmail) {
      user = await prisma.user.update({
        where: { id: byEmail.id },
        data: {
          lastLoginAt: new Date(),
          ...(!identity.isPreview && byEmail.isDemoAccount
            ? { firebaseUid: identity.uid, isDemoAccount: false }
            : {}),
          ...(isInitialAdmin ? { role: 'ADMIN' } : {}),
        },
        include: { profile: true, settings: true, interventionSettings: true },
      });
    } else {
      user = await prisma.user.create({
        data: {
          firebaseUid: identity.uid,
          email: emailLower,
          role: isInitialAdmin ? 'ADMIN' : 'USER',
          status: 'ACTIVE',
          isDemoAccount: Boolean(identity.isPreview),
          lastLoginAt: new Date(),
          profile: {
            create: {
              displayName: identity.name || emailLower.split('@')[0],
              photoUrl: identity.picture || null,
            },
          },
          settings: {
            create: {
              timezone: 'Asia/Dhaka',
              language: 'en',
            },
          },
          interventionSettings: {
            create: {
              strictnessLevel: 2,
            },
          },
        },
        include: { profile: true, settings: true, interventionSettings: true },
      });
    }
  } else {
    user = await prisma.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: new Date(),
        ...(isInitialAdmin && user.role !== 'ADMIN' ? { role: 'ADMIN' } : {}),
      },
      include: { profile: true, settings: true, interventionSettings: true },
    });
  }

  return user;
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Missing Bearer token.' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const identity = await verifyBearerToken(token);
  if (!identity) {
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
  if (!identity.emailVerified) {
    return res.status(403).json({
      error: 'Please verify your email address before accessing your FocusTrace workspace.',
      code: 'EMAIL_NOT_VERIFIED',
    });
  }

  const user = await upsertUserFromVerifiedIdentity(identity);
  if (user.status === 'SUSPENDED') {
    return res.status(403).json({ error: 'Account has been suspended by an administrator.' });
  }

  req.user = {
    id: user.id,
    firebaseUid: user.firebaseUid,
    email: user.email,
    role: user.role === 'ADMIN' ? 'ADMIN' : 'USER',
    status: user.status,
    isDemoAccount: user.isDemoAccount,
  };

  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (req.user.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Administrator privileges required.' });
  }
  next();
}
