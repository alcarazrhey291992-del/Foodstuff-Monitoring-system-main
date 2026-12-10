import { auth, db } from "./firebase-config.js";
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  doc,
  getDoc
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const ADMINS = ["asanctuary171@gmail.com", "sc.foncr@dswd.gov.ph", "mmobileaseph@gmail.com"];
export const ADMIN_EMAIL = ADMINS[0];
export const LOGIN_SESSION_KEY = "dswd-foodstuff-login-session";
export const authReady = auth.authStateReady();

const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });

export function normalizeEmail(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

export function isAdminEmail(email) {
  return ADMINS.includes(normalizeEmail(email));
}

export async function signInWithGoogle() {
  await authReady;
  await setPersistence(auth, browserSessionPersistence);
  return signInWithPopup(auth, provider);
}

export async function registerUser(email, password, fullName) {
  await authReady;
  const normalizedEmail = normalizeEmail(email);
  const displayName = typeof fullName === "string" ? fullName.trim() : "";
  if (!displayName) throw new Error("Enter your full name.");

  await setPersistence(auth, browserSessionPersistence);
  const result = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
  await updateProfile(result.user, { displayName });
  await sendEmailVerification(result.user);
  await signOut(auth);
}

export async function loginUser(email, password, rememberMe = false) {
  await authReady;
  await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
  const result = await signInWithEmailAndPassword(auth, normalizeEmail(email), password);
  if (!result.user.emailVerified) {
    await sendEmailVerification(result.user);
    await signOut(auth);
    throw new Error("Please verify your email.");
  }
  return result.user;
}

export async function resetPassword(email) {
  await sendPasswordResetEmail(auth, normalizeEmail(email));
}

export async function signOutUser() {
  await authReady;
  await signOut(auth);
}

export function waitForAuthUser() {
  return new Promise((resolve, reject) => {
    let unsubscribe = () => {};
    unsubscribe = onAuthStateChanged(auth, user => {
      unsubscribe();
      resolve(user);
    }, reject);
  });
}

export function memberRefFor(email) {
  return doc(db, "members", normalizeEmail(email));
}

export async function getMember(email) {
  const snapshot = await getDoc(memberRefFor(email));
  return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
}

export async function requireAppAccess(adminOnly = false) {
  try {
    await authReady;
    const user = await waitForAuthUser();
    if (!user?.email || user.emailVerified !== true) {
      window.location.replace("./index.html");
      return false;
    }

    const email = normalizeEmail(user.email);
    if (isAdminEmail(email)) return true;
    if (adminOnly) {
      window.location.replace("./index.html");
      return false;
    }

    const member = await getMember(email);
    if (!member || member.status !== "approved") {
      window.location.replace("./index.html");
      return false;
    }

    await getDoc(doc(db, "config", "units"));
    return true;
  } catch (error) {
    console.error(error?.code ?? "unknown", error?.message ?? String(error));
    window.location.replace("./index.html");
    return false;
  }
}

export { auth, onAuthStateChanged };
