import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User as FirebaseAuthUser,
} from 'firebase/auth';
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
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../../firebase';
import {
  AppNotification,
  MemberProfile,
  MembershipPlan,
  ProBillingCycle,
  SavedTicket,
} from '../../types/lottery';

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  return cleaned.length > 0 ? cleaned : `id_${Date.now()}`;
}

function trunc(val: string, maxLen: number): string {
  return (val || '').trim().slice(0, maxLen);
}

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export interface TicketBookCloudCallbacks {
  onAuthState: (authReady: boolean, fbUser: FirebaseAuthUser | null) => void;
  onProfile: (profile: MemberProfile | null) => void;
  onSavedTickets: (tickets: SavedTicket[]) => void;
  onNotifications: (notis: AppNotification[]) => void;
}

class FirestoreTicketAdapter {
  private unsubscribers: Unsubscribe[] = [];
  private authUnsub: Unsubscribe | null = null;
  private initPromise: Promise<void> | null = null;

  start(callbacks: TicketBookCloudCallbacks) {
    if (this.authUnsub) return;

    this.authUnsub = onAuthStateChanged(auth, async (fbUser) => {
      this.cleanupListeners();

      if (!fbUser) {
        callbacks.onAuthState(true, null);
        callbacks.onProfile(null);
        callbacks.onSavedTickets([]);
        callbacks.onNotifications([]);
        return;
      }

      const uid = sanitizeId(fbUser.uid);
      callbacks.onAuthState(true, fbUser);

      this.initPromise = this.ensureUserInitialized(fbUser);
      await this.initPromise;

      this.unsubscribers.push(
        onSnapshot(
          doc(db, 'users', uid),
          (snap) => {
            if (!snap.exists()) return;
            const d = snap.data();
            callbacks.onProfile({
              id: d.id,
              email: d.email || fbUser.email || '',
              full_name: d.full_name || fbUser.displayName || 'Thành viên XoSoVN',
              plan: d.plan === 'PRO' ? 'PRO' : 'FREE',
              pro_billing_cycle:
                d.pro_billing_cycle === 'MONTHLY' || d.pro_billing_cycle === 'YEARLY'
                  ? d.pro_billing_cycle
                  : 'NONE',
              created_at: tsToIso(d.createdAt),
              alert_settings: {
                draw_reminder: d.notification_draw_reminder ?? true,
                ticket_result_alert: d.notification_ticket_alert ?? true,
                jackpot_power_threshold_billion: Number(d.notification_jackpot_power_billion ?? 80),
                jackpot_mega_threshold_billion: Number(d.notification_jackpot_mega_billion ?? 25),
              },
            });
          },
          (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
        )
      );

      this.unsubscribers.push(
        onSnapshot(
          query(collection(db, 'saved_tickets'), where('user_id', '==', uid), limit(100)),
          (snap) => {
            const list: SavedTicket[] = snap.docs
              .map((docSnap) => {
                const d = docSnap.data();
                return {
                  id: d.id,
                  user_id: d.user_id,
                  game_type: d.game_type,
                  station_code: d.station_code,
                  station_name: d.station_name,
                  draw_date: d.draw_date,
                  numbers_json: Array.isArray(d.numbers_json) ? d.numbers_json : [],
                  qty: Number(d.qty ?? 1),
                  purchase_channel:
                    d.purchase_channel === 'VIETLOTT_SMS'
                      ? ('VIETLOTT_SMS' as const)
                      : ('PAPER' as const),
                  has_local_photo: Boolean(d.has_local_photo),
                  note: d.note || '',
                  check_status: d.check_status || 'WAITING',
                  win_tier: d.win_tier,
                  win_amount: Number(d.win_amount ?? 0),
                  tax_amount: d.tax_amount !== undefined ? Number(d.tax_amount) : undefined,
                  net_win_amount:
                    d.net_win_amount !== undefined ? Number(d.net_win_amount) : undefined,
                  checked_draw_period: d.checked_draw_period,
                  created_at: tsToIso(d.createdAt),
                  updated_at: tsToIso(d.updatedAt),
                };
              })
              .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
            callbacks.onSavedTickets(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'saved_tickets')
        )
      );

      this.unsubscribers.push(
        onSnapshot(
          query(collection(db, 'notifications'), where('user_id', '==', uid), limit(30)),
          (snap) => {
            const list: AppNotification[] = snap.docs
              .map((docSnap) => {
                const d = docSnap.data();
                return {
                  id: d.id,
                  user_id: d.user_id,
                  title: d.title,
                  message: d.message,
                  category: d.category,
                  read: Boolean(d.read),
                  created_at: tsToIso(d.createdAt),
                };
              })
              .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
            callbacks.onNotifications(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
        )
      );
    });
  }

  private cleanupListeners() {
    this.unsubscribers.forEach((u) => u());
    this.unsubscribers = [];
  }

  async signInWithGoogle() {
    return signInWithPopup(auth, googleProvider);
  }

  async signOutGoogle() {
    await signOut(auth);
  }

  private async ensureUserInitialized(fbUser: FirebaseAuthUser) {
    const uid = sanitizeId(fbUser.uid);
    const userRef = doc(db, 'users', uid);

    try {
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        const existingData = userSnap.data();
        // Chuyển đổi tự động 1 lần cho tài khoản cũ trước khi bỏ ví/mua vé
        if (!('plan' in existingData)) {
          await setDoc(userRef, {
            id: uid,
            email: trunc(existingData.email || fbUser.email || `${uid}@xosovn.vn`, 160),
            full_name: trunc(
              existingData.full_name || fbUser.displayName || 'Thành viên XoSoVN',
              120
            ),
            plan: 'FREE',
            pro_billing_cycle: 'NONE',
            notification_draw_reminder: Boolean(existingData.notification_draw_reminder ?? true),
            notification_ticket_alert: Boolean(existingData.notification_ticket_alert ?? true),
            notification_jackpot_power_billion: Math.max(
              30,
              Math.min(1000, Number(existingData.notification_jackpot_threshold ?? 80))
            ),
            notification_jackpot_mega_billion: 25,
            createdAt: existingData.createdAt || serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        return;
      }

      await setDoc(userRef, {
        id: uid,
        email: trunc(fbUser.email || `${uid}@xosovn.vn`, 160),
        full_name: trunc(fbUser.displayName || 'Thành viên XoSoVN', 120),
        plan: 'FREE',
        pro_billing_cycle: 'NONE',
        notification_draw_reminder: true,
        notification_ticket_alert: true,
        notification_jackpot_power_billion: 80,
        notification_jackpot_mega_billion: 25,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
    }
  }

  async persistSavedTicket(ticket: SavedTicket) {
    if (this.initPromise) await this.initPromise;
    const tid = sanitizeId(ticket.id);
    const uid = sanitizeId(ticket.user_id);

    try {
      await setDoc(doc(db, 'saved_tickets', tid), {
        id: tid,
        user_id: uid,
        game_type: ticket.game_type,
        station_code: trunc(ticket.station_code, 24),
        station_name: trunc(ticket.station_name, 80),
        draw_date: trunc(ticket.draw_date, 20),
        numbers_json: ticket.numbers_json.slice(0, 20).map((s) => trunc(s, 20)),
        qty: Math.max(1, Math.min(100, Math.floor(ticket.qty))),
        purchase_channel: ticket.purchase_channel,
        has_local_photo: Boolean(ticket.has_local_photo),
        note: trunc(ticket.note, 200),
        check_status: 'WAITING',
        win_amount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `saved_tickets/${tid}`);
    }
  }

  async persistTicketCheckUpdates(params: {
    updatedTickets: SavedTicket[];
    notifications: Omit<AppNotification, 'id' | 'read' | 'created_at'>[];
  }) {
    if (params.updatedTickets.length === 0 && params.notifications.length === 0) return;
    if (this.initPromise) await this.initPromise;

    const batch = writeBatch(db);

    for (const t of params.updatedTickets) {
      const tid = sanitizeId(t.id);
      const patch: Record<string, unknown> = {
        check_status: t.check_status,
        win_amount: t.win_amount,
        updatedAt: serverTimestamp(),
      };
      if (t.win_tier !== undefined) patch.win_tier = trunc(t.win_tier, 160);
      if (t.tax_amount !== undefined) patch.tax_amount = t.tax_amount;
      if (t.net_win_amount !== undefined) patch.net_win_amount = t.net_win_amount;
      if (t.checked_draw_period !== undefined) {
        patch.checked_draw_period = trunc(t.checked_draw_period, 40);
      }
      batch.update(doc(db, 'saved_tickets', tid), patch);
    }

    for (const n of params.notifications) {
      const nid = sanitizeId(`noti_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
      batch.set(doc(db, 'notifications', nid), {
        id: nid,
        user_id: sanitizeId(n.user_id),
        title: trunc(n.title, 140),
        message: trunc(n.message, 400),
        category: n.category,
        read: false,
        createdAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'saved_tickets');
    }
  }

  async deleteSavedTicket(ticketId: string) {
    const tid = sanitizeId(ticketId);
    try {
      await deleteDoc(doc(db, 'saved_tickets', tid));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `saved_tickets/${tid}`);
    }
  }

  async persistAlertSettings(
    userId: string,
    fullName: string,
    settings: MemberProfile['alert_settings']
  ) {
    const uid = sanitizeId(userId);
    try {
      await updateDoc(doc(db, 'users', uid), {
        full_name: trunc(fullName || 'Thành viên XoSoVN', 120),
        notification_draw_reminder: settings.draw_reminder,
        notification_ticket_alert: settings.ticket_result_alert,
        notification_jackpot_power_billion: Math.max(
          30,
          Math.min(1000, Number(settings.jackpot_power_threshold_billion))
        ),
        notification_jackpot_mega_billion: Math.max(
          12,
          Math.min(500, Number(settings.jackpot_mega_threshold_billion))
        ),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
    }
  }

  async persistMembershipPlan(userId: string, plan: MembershipPlan, cycle: ProBillingCycle) {
    const uid = sanitizeId(userId);
    try {
      await updateDoc(doc(db, 'users', uid), {
        plan,
        pro_billing_cycle: cycle,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
    }
  }

  async persistNotification(n: Omit<AppNotification, 'id' | 'read' | 'created_at'>) {
    if (this.initPromise) await this.initPromise;
    const nid = sanitizeId(`noti_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
    try {
      await setDoc(doc(db, 'notifications', nid), {
        id: nid,
        user_id: sanitizeId(n.user_id),
        title: trunc(n.title, 140),
        message: trunc(n.message, 400),
        category: n.category,
        read: false,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `notifications/${nid}`);
    }
  }

  async persistMarkNotificationsRead(notis: AppNotification[]) {
    const validCategories = new Set(['DRAW', 'PRIZE', 'JACKPOT', 'SYSTEM']);
    const unread = notis.filter((n) => !n.read);
    if (unread.length === 0) return;
    const batch = writeBatch(db);
    unread.forEach((n) => {
      const ref = doc(db, 'notifications', sanitizeId(n.id));
      if (validCategories.has(n.category)) {
        batch.update(ref, { read: true });
      } else {
        batch.delete(ref);
      }
    });
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'notifications');
    }
  }
}

export const firestoreTicketAdapter = new FirestoreTicketAdapter();
