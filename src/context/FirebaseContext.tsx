import React, { createContext, useContext, useEffect, useState } from 'react';
import { User as FirebaseUser, onAuthStateChanged } from 'firebase/auth';
import { auth, authPersistenceReady, googleAccountSignIn } from '../services/firebase';
import {
  FirestoreWorkspaceDoc,
  ensureUserProfilesInFirestore,
  subscribeToUserWorkspaces,
} from '../services/firestoreSyncService';
import { googleDriveSignOut } from '../services/googleDriveService';

interface FirebaseContextType {
  firebaseUser: FirebaseUser | null;
  authReady: boolean;
  workspaces: FirestoreWorkspaceDoc[];
  firestoreError: string | null;
  signInWithGoogle: () => Promise<FirebaseUser>;
  signOutFirebase: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextType | null>(null);

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [workspaces, setWorkspaces] = useState<FirestoreWorkspaceDoc[]>([]);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;

    void authPersistenceReady.then(() => {
      if (!active) return;
      unsubscribe = onAuthStateChanged(auth, (user) => {
        setFirebaseUser(user);
        setAuthReady(true);
        if (!user) {
          setWorkspaces([]);
          setFirestoreError(null);
        }
      });
    });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  // Only attach Firestore onSnapshot listener when auth is ready and user is authenticated
  useEffect(() => {
    if (!authReady || !firebaseUser) return;

    void ensureUserProfilesInFirestore(firebaseUser).catch((err) => {
      setFirestoreError(err instanceof Error ? err.message : String(err));
    });

    const unsubscribe = subscribeToUserWorkspaces(
      firebaseUser.uid,
      (list) => {
        setWorkspaces(list);
        setFirestoreError(null);
      },
      (err) => {
        setFirestoreError(err.message);
      }
    );

    return unsubscribe;
  }, [authReady, firebaseUser]);

  const signInWithGoogle = async (): Promise<FirebaseUser> => {
    const { user } = await googleAccountSignIn();
    try {
      await ensureUserProfilesInFirestore(user);
    } catch {
      // Surface via firestoreError listener without blocking Google authentication
    }
    return user;
  };

  const signOutFirebase = async (): Promise<void> => {
    await googleDriveSignOut();
  };

  return (
    <FirebaseContext.Provider
      value={{
        firebaseUser,
        authReady,
        workspaces,
        firestoreError,
        signInWithGoogle,
        signOutFirebase,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
};

export const useFirebase = (): FirebaseContextType => {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase doit être utilisé dans FirebaseProvider.');
  }
  return ctx;
};
