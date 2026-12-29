/** Puertos de UI (ui/ no importa data/; recibe adaptadores por inyección). */
import type {
  Account, Category, FinanceSnapshot, FinancialDocument, InviteCode, IsoDate, MonthKey, PersonTheme, Profile, QuickShortcut,
  Receivable, RecurringExpense, SavingsGoal, Transaction, TransactionDraft, Uuid,
} from '../domain/types.ts';
import type {
  AccountInput, Backup, CategoryInput, DocumentMetadataUpdateInput, NewFinancialDocumentInput, QuickShortcutInput,
  ReceivableUpdateInput, RecurringExpenseInput, SavingsGoalInput,
} from '../domain/schemas.ts';

export interface SharedExpenseInput {
  account_id: Uuid; category_id: Uuid; occurred_on: IsoDate; own_share: number; lent_share: number;
  debtor_name: string; description: string; note?: string | null; tags?: string[];
}

export interface FinanceRepositoryPort {
  fetchSnapshot(userId: Uuid): Promise<FinanceSnapshot>;
  createTransaction(userId: Uuid, draft: TransactionDraft): Promise<Transaction>;
  updateTransaction(userId: Uuid, id: Uuid, patch: Partial<TransactionDraft>): Promise<Transaction>;
  deleteTransaction(userId: Uuid, id: Uuid): Promise<void>;
  createSharedExpense(userId: Uuid, input: SharedExpenseInput): Promise<Uuid>;
  settleReceivable(userId: Uuid, receivableId: Uuid, settledAccountId: Uuid, settledOn: IsoDate): Promise<void>;
  createTransfer(userId: Uuid, input: { account_id: Uuid; destination_account_id: Uuid; amount: number; occurred_on: IsoDate; note?: string | null }): Promise<Transaction>;
  createSavingsContribution(userId: Uuid, input: { account_id: Uuid; destination_account_id: Uuid; savings_goal_id: Uuid; amount: number; occurred_on: IsoDate; note?: string | null }): Promise<Transaction>;
  sweepCarryoverToGoal(userId: Uuid, input: { month: MonthKey; accountId: Uuid; destinationAccountId: Uuid; savingsGoalId: Uuid; occurredOn?: IsoDate }): Promise<Transaction | null>;
  markRecurringPaid(userId: Uuid, rec: RecurringExpense, occurredOn: IsoDate): Promise<Transaction>;
  updateProfile(userId: Uuid, patch: Partial<Profile>): Promise<Profile>;
  createAccount(userId: Uuid, input: AccountInput): Promise<Account>;
  updateAccount(userId: Uuid, id: Uuid, input: AccountInput): Promise<Account>;
  deleteAccount(userId: Uuid, id: Uuid): Promise<void>;
  createCategory(userId: Uuid, input: CategoryInput): Promise<Category>;
  updateCategory(userId: Uuid, id: Uuid, input: CategoryInput): Promise<Category>;
  deleteCategory(userId: Uuid, id: Uuid): Promise<void>;
  createGoal(userId: Uuid, input: SavingsGoalInput): Promise<SavingsGoal>;
  updateGoal(userId: Uuid, id: Uuid, input: SavingsGoalInput): Promise<SavingsGoal>;
  deleteGoal(userId: Uuid, id: Uuid): Promise<void>;
  setPrimaryGoal(userId: Uuid, id: Uuid): Promise<void>;
  createRecurringExpense(userId: Uuid, input: RecurringExpenseInput): Promise<RecurringExpense>;
  updateRecurringExpense(userId: Uuid, id: Uuid, input: RecurringExpenseInput): Promise<RecurringExpense>;
  deleteRecurringExpense(userId: Uuid, id: Uuid): Promise<void>;
  updateReceivable(userId: Uuid, id: Uuid, input: ReceivableUpdateInput): Promise<Receivable>;
  deleteReceivable(userId: Uuid, id: Uuid): Promise<void>;
  createShortcut(userId: Uuid, input: QuickShortcutInput): Promise<QuickShortcut>;
  updateShortcut(userId: Uuid, id: Uuid, input: QuickShortcutInput): Promise<QuickShortcut>;
  deleteShortcut(userId: Uuid, id: Uuid): Promise<void>;
  restoreBackup(userId: Uuid, backup: Backup): Promise<void>;
}

export interface AuthSignUpInput {
  email: string;
  password: string;
  inviteCode: string;
  displayName?: string;
  captchaToken?: string;
}

export interface AuthSignUpResult {
  ok: boolean;
  error: string | null;
  needsConfirmation?: boolean;
}

export interface AuthAdapter {
  signInWithPassword(email: string, password: string, captchaToken?: string): Promise<{ ok: boolean; error: string | null }>;
  signUpWithInvite(input: AuthSignUpInput): Promise<AuthSignUpResult>;
  requestPasswordReset(email: string, captchaToken?: string): Promise<void>;
  updateRecoveredPassword(newPassword: string): Promise<void>;
  signOut(): Promise<void>;
  getSession(): Promise<{ userId: Uuid | null }>;
  onAuthStateChange(cb: (userId: Uuid | null, event: string) => void): () => void;
}

export interface PinAdapter {
  isPinSet(userId: Uuid): boolean;
  verifyPin(userId: Uuid, pin: string): Promise<boolean>;
  setPin(userId: Uuid, pin: string): Promise<void>;
  clearPin(userId: Uuid): void;
  /** Borra la clave global de versiones anteriores al cerrar sesion. */
  clearLegacyPin?(): void;
}

export interface InviteAdapter {
  list(): Promise<InviteCode[]>;
  create(note?: string | null): Promise<InviteCode>;
  revoke(id: Uuid): Promise<void>;
}

export interface PeopleAdapter {
  /** Personas con el mínimo de datos (id, nombre, rol, pink_mode). Solo admins. */
  list(): Promise<PersonTheme[]>;
  setPinkMode(personId: Uuid, enabled: boolean): Promise<boolean>;
}

export interface DocumentAdapter {
  list(userId: Uuid): Promise<FinancialDocument[]>;
  upload(userId: Uuid, file: File, input: NewFinancialDocumentInput): Promise<FinancialDocument>;
  download(doc: FinancialDocument): Promise<Blob>;
  remove(userId: Uuid, doc: FinancialDocument): Promise<void>;
  link(userId: Uuid, documentId: Uuid, transactionId: Uuid | null): Promise<FinancialDocument>;
  updateMetadata(userId: Uuid, documentId: Uuid, input: DocumentMetadataUpdateInput): Promise<FinancialDocument>;
}
