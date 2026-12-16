import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  firebaseAuth,
  firestoreDb,
  handleFirestoreError,
  OperationType,
} from './firebase';

function getVerifiedUid(): string | null {
  const user = firebaseAuth.currentUser;
  if (!user || !user.emailVerified) return null;
  return user.uid;
}

function clampStr(val: string | undefined | null, maxLen: number, fallback = ''): string {
  const clean = (val ?? fallback).trim();
  return clean.length > maxLen ? clean.slice(0, maxLen) : clean;
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || 'default';
}

export async function syncUserProfileToFirestore(params: {
  displayName: string;
  email: string;
  careerGoal?: string;
  dailyStudyGoalM?: number;
  dailyWorkGoalM?: number;
  socialLimitM?: number;
  targetSleepH?: number;
}): Promise<void> {
  const uid = getVerifiedUid();
  if (!uid) return;
  const path = `users/${uid}/profile`;
  const ref = doc(firestoreDb, path, 'main');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        userId: uid,
        displayName: clampStr(params.displayName, 80, params.email.split('@')[0] || 'Scholar'),
        email: clampStr(params.email, 160),
        emailVerified: true,
        careerGoal: clampStr(params.careerGoal, 160, 'Deep Work & Career Mastery'),
        dailyStudyGoalM: Math.min(720, Math.max(15, params.dailyStudyGoalM ?? 180)),
        dailyWorkGoalM: Math.min(720, Math.max(15, params.dailyWorkGoalM ?? 240)),
        socialLimitM: Math.min(480, Math.max(0, params.socialLimitM ?? 30)),
        targetSleepH: Math.min(14, Math.max(4, params.targetSleepH ?? 8)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: clampStr(params.displayName, 80, params.email.split('@')[0] || 'Scholar'),
        careerGoal: clampStr(params.careerGoal, 160, 'Deep Work & Career Mastery'),
        dailyStudyGoalM: Math.min(720, Math.max(15, params.dailyStudyGoalM ?? 180)),
        dailyWorkGoalM: Math.min(720, Math.max(15, params.dailyWorkGoalM ?? 240)),
        socialLimitM: Math.min(480, Math.max(0, params.socialLimitM ?? 30)),
        targetSleepH: Math.min(14, Math.max(4, params.targetSleepH ?? 8)),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${path}/main`);
  }
}

export async function syncUserSettingsToFirestore(params: {
  timezone: string;
  language: 'en' | 'bn';
  monitoringPaused: boolean;
  consentGranted: boolean;
  sleepWindowStart?: string;
  wakeWindowTarget?: string;
  strictnessLevel: number;
}): Promise<void> {
  const uid = getVerifiedUid();
  if (!uid) return;
  const path = `users/${uid}/settings`;
  const ref = doc(firestoreDb, path, 'main');
  try {
    const snap = await getDoc(ref);
    const body = {
      timezone: clampStr(params.timezone, 64, 'Asia/Dhaka'),
      language: params.language === 'bn' ? 'bn' : 'en',
      monitoringPaused: Boolean(params.monitoringPaused),
      consentGranted: Boolean(params.consentGranted),
      sleepWindowStart: clampStr(params.sleepWindowStart, 5, '23:30'),
      wakeWindowTarget: clampStr(params.wakeWindowTarget, 5, '07:00'),
      strictnessLevel: Math.min(4, Math.max(1, Math.round(params.strictnessLevel || 2))),
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, {
        userId: uid,
        ...body,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, body);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${path}/main`);
  }
}

export async function syncTaskToFirestore(task: {
  id: string;
  title: string;
  description?: string | null;
  category: string;
  taskNature: string;
  priority: string;
  status: string;
  estimatedMinutes: number;
  completedMinutes?: number;
  scheduledDate: string;
  deadline?: string | null;
  preferredStartTime?: string | null;
  preferredEndTime?: string | null;
}): Promise<void> {
  const uid = getVerifiedUid();
  if (!uid) return;
  const taskId = sanitizeId(task.id);
  const path = `users/${uid}/tasks`;
  const ref = doc(firestoreDb, path, taskId);
  const estimated = Math.min(480, Math.max(1, Math.round(task.estimatedMinutes)));
  const completed = Math.min(1440, Math.max(0, Math.round(task.completedMinutes ?? 0)));
  const remaining = Math.max(0, Math.min(480, estimated - completed));
  const payload = {
    title: clampStr(task.title, 160, 'Untitled Task'),
    description: task.description ? clampStr(task.description, 600) : null,
    category: ['daily', 'study', 'programming', 'assignment', 'work'].includes(task.category)
      ? task.category
      : 'study',
    taskNature: ['MANDATORY', 'OPTIONAL', 'HABIT', 'CAREER_GOAL'].includes(task.taskNature)
      ? task.taskNature
      : 'MANDATORY',
    priority: ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].includes(task.priority) ? task.priority : 'MEDIUM',
    status: ['PENDING', 'IN_PROGRESS', 'COMPLETED'].includes(task.status) ? task.status : 'PENDING',
    estimatedMinutes: estimated,
    completedMinutes: completed,
    remainingMinutes: remaining,
    scheduledDate: clampStr(task.scheduledDate, 10, new Date().toISOString().slice(0, 10)),
    deadline: task.deadline ? clampStr(task.deadline, 40) : null,
    preferredStartTime: task.preferredStartTime ? clampStr(task.preferredStartTime, 5) : null,
    preferredEndTime: task.preferredEndTime ? clampStr(task.preferredEndTime, 5) : null,
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: taskId,
        userId: uid,
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else if (snap.data()?.status === 'COMPLETED' && payload.status === 'PENDING') {
      await updateDoc(ref, { status: 'PENDING', updatedAt: serverTimestamp() });
    } else if (snap.data()?.status !== 'COMPLETED') {
      await updateDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${path}/${taskId}`);
  }
}

export async function deleteTaskFromFirestore(taskId: string): Promise<void> {
  const uid = getVerifiedUid();
  if (!uid) return;
  const cleanId = sanitizeId(taskId);
  const path = `users/${uid}/tasks/${cleanId}`;
  try {
    await deleteDoc(doc(firestoreDb, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function syncScheduleSnapshotToFirestore(params: {
  algorithm: 'A_STAR' | 'AO_STAR';
  dateKey: string;
  summary: string;
  feasible?: boolean;
  outdated?: boolean;
}): Promise<void> {
  const uid = getVerifiedUid();
  if (!uid) return;
  const docId = sanitizeId(`${params.algorithm.toLowerCase()}_${params.dateKey}`);
  const path = `users/${uid}/schedules`;
  const ref = doc(firestoreDb, path, docId);
  try {
    const snap = await getDoc(ref);
    const body = {
      algorithm: params.algorithm,
      dateKey: clampStr(params.dateKey, 10, new Date().toISOString().slice(0, 10)),
      summary: clampStr(params.summary, 1000, 'Schedule snapshot updated'),
      feasible: params.feasible ?? true,
      outdated: params.outdated ?? false,
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, {
        userId: uid,
        ...body,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, body);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${path}/${docId}`);
  }
}

export async function syncWebsiteLimitToFirestore(params: {
  domain: string;
  dailyLimitMin: number;
  timedAccessMin?: number;
  strictBlock: boolean;
  enabled: boolean;
}): Promise<void> {
  const uid = getVerifiedUid();
  if (!uid) return;
  const limitId = sanitizeId(params.domain.toLowerCase());
  const path = `users/${uid}/websiteLimits`;
  const ref = doc(firestoreDb, path, limitId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        userId: uid,
        domain: clampStr(params.domain.toLowerCase(), 120),
        dailyLimitMin: Math.min(480, Math.max(1, Math.round(params.dailyLimitMin))),
        timedAccessMin: Math.min(120, Math.max(1, Math.round(params.timedAccessMin ?? 10))),
        strictBlock: Boolean(params.strictBlock),
        enabled: Boolean(params.enabled),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        dailyLimitMin: Math.min(480, Math.max(1, Math.round(params.dailyLimitMin))),
        timedAccessMin: Math.min(120, Math.max(1, Math.round(params.timedAccessMin ?? 10))),
        strictBlock: Boolean(params.strictBlock),
        enabled: Boolean(params.enabled),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${path}/${limitId}`);
  }
}

export function subscribeToVerifiedUserTasks(
  uid: string,
  onChange: () => void
): Unsubscribe {
  const path = `users/${uid}/tasks`;
  const q = query(collection(firestoreDb, path), where('userId', '==', uid), limit(50));
  return onSnapshot(
    q,
    () => {
      onChange();
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}
