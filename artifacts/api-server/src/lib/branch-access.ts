import { seedBranchDocumentNumberingConfig } from "./branch-migration";

export type NormalizedRole =
  | "super_admin"
  | "developer"
  | "branch_manager"
  | "branch_accountant"
  | "sales_employee"
  | "reservations_employee"
  | "visa_employee"
  | "cashier"
  | "warehouse_employee"
  | "employee";

const ROLE_ALIASES: Record<string, NormalizedRole> = {
  developer: "developer",
  "مطور": "developer",
  super_admin: "super_admin",
  admin: "super_admin",
  general_manager: "super_admin",
  manager: "super_admin",
  "مدير": "super_admin",
  "مدير عام": "super_admin",
  "مدير عام الشركة": "super_admin",
  "المدير الرئيسي": "super_admin",
  "مدير النظام": "super_admin",
  branch_manager: "branch_manager",
  "مدير فرع": "branch_manager",
  branch_accountant: "branch_accountant",
  accountant: "branch_accountant",
  "محاسب": "branch_accountant",
  "محاسب فرع": "branch_accountant",
  sales_employee: "sales_employee",
  sales: "sales_employee",
  "موظف مبيعات": "sales_employee",
  reservations_employee: "reservations_employee",
  gds_spec: "reservations_employee",
  "موظف حجوزات": "reservations_employee",
  "مسؤول الحجوزات": "reservations_employee",
  visa_employee: "visa_employee",
  "موظف تأشيرات": "visa_employee",
  cashier: "cashier",
  "كاشير": "cashier",
  "أمين صندوق": "cashier",
  warehouse_employee: "warehouse_employee",
  storekeeper: "warehouse_employee",
  "أمين مخزن": "warehouse_employee",
  "موظف مستودع": "warehouse_employee",
  employee: "employee",
  hr: "employee",
  purchasing: "employee",
  website_manager: "employee",
  "موظف": "employee",
};

export function normalizeRole(role?: string | null, username?: string | null): NormalizedRole {
  const uname = String(username || "").trim().toLowerCase();
  const r = String(role || "").trim().toLowerCase();
  if (uname === "developer" || r === "developer") return "developer";
  if (uname === "admin" && (!r || r === "admin" || r === "super_admin")) return "super_admin";
  if (ROLE_ALIASES[r]) return ROLE_ALIASES[r];
  return "employee";
}

export function isSuperAdminUser(user: any): boolean {
  if (!user) return false;
  const norm = normalizeRole(user.role, user.username);
  if (norm === "developer" || norm === "super_admin") return true;
  if (Number(user.can_access_all_branches) === 1 || user.can_access_all_branches === true) return true;
  return false;
}

export function isBranchManagerUser(user: any): boolean {
  if (!user) return false;
  return normalizeRole(user.role, user.username) === "branch_manager";
}

export function canManageBranchUsers(user: any): boolean {
  if (!user) return false;
  if (isSuperAdminUser(user)) return true;
  if (isBranchManagerUser(user)) return true;
  if (Array.isArray(user.allowed_modules) && user.allowed_modules.includes("sys_admin")) return true;
  return false;
}

export function parseManagedBranchIds(raw: any): number[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0);
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0);
      }
    } catch {}
  }
  return [];
}

/**
 * Returns `null` when user is authorized across ALL branches (Super Admin / full access).
 * Otherwise returns an array of authorized positive branch IDs (always at least [user.branch_id || 1]).
 */
export function getAuthorizedBranchIds(user: any): number[] | null {
  if (!user) return [];
  if (isSuperAdminUser(user)) return null;
  const primary = Number(user.branch_id || user.default_branch_id || 1);
  const validPrimary = Number.isInteger(primary) && primary > 0 ? primary : 1;
  const extra = parseManagedBranchIds(user.managed_branch_ids);
  return Array.from(new Set([validPrimary, ...extra]));
}

export function getUserPrimaryBranchId(user: any): number {
  const b = Number(user?.branch_id || user?.default_branch_id || 1);
  return Number.isInteger(b) && b > 0 ? b : 1;
}

export class BranchAccessError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/**
 * Resolves the branch filter for GET/list queries.
 * - Super admins get `null` (all branches) unless `requestedBranchId` is specified.
 * - Branch-restricted users MUST stay within their authorized branches. Passing another branch's ID throws BranchAccessError(403).
 */
export function resolveReadableBranchFilter(user: any, requestedBranchId?: any): number[] | null {
  const allowed = getAuthorizedBranchIds(user);
  const raw = requestedBranchId !== undefined && requestedBranchId !== null ? String(requestedBranchId).trim() : "";

  if (!raw || raw === "all" || raw === "0") {
    return allowed;
  }

  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new BranchAccessError(400, "معرّف الفرع المحدد غير صالح");
  }

  if (allowed !== null && !allowed.includes(parsed)) {
    throw new BranchAccessError(403, "غير مصرح بالوصول إلى بيانات فرع آخر");
  }

  return [parsed];
}

/**
 * Resolves the `branch_id` to write into a new record or filter a write target.
 * - Never trusts a spoofed `branch_id` from a branch-restricted user.
 */
export function resolveWritableBranchId(targetDb: any, user: any, requestedBranchId?: any): number {
  const primary = getUserPrimaryBranchId(user);
  const allowed = getAuthorizedBranchIds(user);

  let targetBranchId = primary;
  const raw = requestedBranchId !== undefined && requestedBranchId !== null ? String(requestedBranchId).trim() : "";

  if (raw !== "") {
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      throw new BranchAccessError(400, "معرّف الفرع المحدد غير صالح");
    }
    if (allowed !== null && !allowed.includes(parsed)) {
      throw new BranchAccessError(403, "غير مصرح بتسجيل أو تعديل عمليات على فرع آخر");
    }
    targetBranchId = parsed;
  }

  if (targetDb) {
    const branchRow = targetDb.prepare("SELECT id, active FROM branches WHERE id = ?").get(targetBranchId) as any;
    if (!branchRow) {
      throw new BranchAccessError(400, `الفرع رقم ${targetBranchId} غير موجود في النظام`);
    }
    if (Number(branchRow.active) === 0 && !isSuperAdminUser(user)) {
      throw new BranchAccessError(403, "هذا الفرع معطل حالياً ولا يمكن تنفيذ عمليات عليه");
    }
  }

  return targetBranchId;
}

export function assertRecordBranchAccess(user: any, recordBranchId: any): void {
  const allowed = getAuthorizedBranchIds(user);
  if (allowed === null) return;
  const normalizedBranch = Number(recordBranchId || 1);
  if (!allowed.includes(normalizedBranch)) {
    throw new BranchAccessError(403, "غير مصرح بالوصول إلى سجل تابع لفرع آخر");
  }
}

export function buildBranchWhereClause(columnExpr: string, allowedBranchIds: number[] | null): { sql: string; params: number[] } {
  if (allowedBranchIds === null) return { sql: "", params: [] };
  if (allowedBranchIds.length === 0) return { sql: " AND 1 = 0 ", params: [] };
  if (allowedBranchIds.length === 1) {
    return { sql: ` AND COALESCE(${columnExpr}, 1) = ? `, params: [allowedBranchIds[0]] };
  }
  const placeholders = allowedBranchIds.map(() => "?").join(", ");
  return { sql: ` AND COALESCE(${columnExpr}, 1) IN (${placeholders}) `, params: allowedBranchIds };
}

export function handleBranchAccessError(res: any, err: any): boolean {
  if (err instanceof BranchAccessError) {
    res.status(err.status).json({ error: err.message });
    return true;
  }
  return false;
}

export function validateStrongPassword(password?: string | null): { valid: boolean; error?: string } {
  const pwd = String(password || "");
  if (pwd.length < 8) {
    return { valid: false, error: "كلمة المرور يجب أن تتكون من 8 أحرف على الأقل" };
  }
  if (!/[A-Za-z\u0600-\u06FF]/.test(pwd) || !/[0-9]/.test(pwd)) {
    return { valid: false, error: "كلمة المرور يجب أن تحتوي على أحرف وأرقام على الأقل لضمان الأمان" };
  }
  return { valid: true };
}

export function generateBranchDocumentNumberAtomic(
  targetDb: any,
  branchId: number,
  docType: string,
  fallbackPrefix: string
): { doc_number: string; seq: number; branch_id: number } {
  const cleanBranchId = Number.isInteger(Number(branchId)) && Number(branchId) > 0 ? Number(branchId) : 1;

  return targetDb.transaction(() => {
    let cfg = targetDb
      .prepare("SELECT * FROM document_numbering_config WHERE branch_id = ? AND doc_type = ?")
      .get(cleanBranchId, docType) as any;

    if (!cfg) {
      const branch = targetDb.prepare("SELECT doc_prefix, code FROM branches WHERE id = ?").get(cleanBranchId) as any;
      seedBranchDocumentNumberingConfig(targetDb, cleanBranchId, branch?.doc_prefix || branch?.code);
      cfg = targetDb
        .prepare("SELECT * FROM document_numbering_config WHERE branch_id = ? AND doc_type = ?")
        .get(cleanBranchId, docType) as any;
    }

    if (!cfg) {
      const tag = cleanBranchId === 1 ? "MAIN" : `BR${cleanBranchId}`;
      const prefix = `${fallbackPrefix}-${tag}`;
      targetDb
        .prepare(
          "INSERT INTO document_numbering_config (branch_id, doc_type, prefix, use_year, seq_length, current_seq, suffix) VALUES (?, ?, ?, 1, 5, 1, '')"
        )
        .run(cleanBranchId, docType, prefix);
      cfg = targetDb
        .prepare("SELECT * FROM document_numbering_config WHERE branch_id = ? AND doc_type = ?")
        .get(cleanBranchId, docType) as any;
    }

    const usedSeq = Math.max(1, Number(cfg.current_seq || 1));
    const seqLen = Math.max(3, Math.min(8, Number(cfg.seq_length || 5)));
    const yearPart = cfg.use_year ? `-${new Date().getFullYear()}` : "";
    const suffixPart = cfg.suffix ? `-${cfg.suffix}` : "";
    const padded = String(usedSeq).padStart(seqLen, "0");
    const docNumber = `${cfg.prefix}${yearPart}-${padded}${suffixPart}`;

    targetDb
      .prepare("UPDATE document_numbering_config SET current_seq = ? WHERE id = ?")
      .run(usedSeq + 1, cfg.id);

    return {
      doc_number: docNumber,
      seq: usedSeq,
      branch_id: cleanBranchId,
    };
  })();
}
