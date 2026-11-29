import { Router } from "express";
import { db, masterDb, hashPassword, isLocalDesktopMode, checkpointDatabase, revokeUserSessions } from "../lib/sqlite";
import { getAuthUser } from "./auth";
import { recordAuditLog } from "./audit";
import {
  buildBranchWhereClause,
  canManageBranchUsers,
  getAuthorizedBranchIds,
  getUserPrimaryBranchId,
  handleBranchAccessError,
  isBranchManagerUser,
  isSuperAdminUser,
  normalizeRole,
  parseManagedBranchIds,
  resolveReadableBranchFilter,
  resolveWritableBranchId,
  validateStrongPassword,
} from "../lib/branch-access";

const router = Router();

function isAdminRole(role?: string) {
  const norm = normalizeRole(role);
  return norm === "super_admin" || norm === "developer";
}

function isProtectedSuperAccount(role?: string, username?: string) {
  const uname = String(username || "").trim().toLowerCase();
  const norm = normalizeRole(role, username);
  return norm === "developer" || norm === "super_admin" || uname === "developer" || uname === "admin";
}

function parseModulesField(val: any): string[] | null {
  if (!val) return null;
  if (Array.isArray(val)) return val.filter((x) => typeof x === "string" && x.trim().length > 0);
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed) return null;
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed.filter((x) => typeof x === "string" && x.trim().length > 0);
    } catch {}
  }
  return null;
}

function serializeModulesField(val: any, isProtectedSuper: boolean): string | null {
  if (isProtectedSuper) return null;
  if (val === undefined || val === null) return null;
  if (Array.isArray(val)) {
    const clean = Array.from(new Set(val.filter((x) => typeof x === "string" && x.trim().length > 0)));
    return clean.length > 0 ? JSON.stringify(clean) : null;
  }
  if (typeof val === "string" && val.trim()) {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed) && parsed.length > 0) return JSON.stringify(parsed);
    } catch {}
  }
  return null;
}

function serializeManagedBranches(val: any): string | null {
  if (!val) return null;
  const arr = parseManagedBranchIds(val);
  return arr.length > 0 ? JSON.stringify(arr) : null;
}

const toUser = (u: any) => {
  const isAdmin = isAdminRole(u.role) || u.username === "admin" || u.username === "developer";
  const isSuper = isProtectedSuperAccount(u.role, u.username);
  const norm = normalizeRole(u.role, u.username);
  return {
    id: u.id,
    username: u.username,
    name: u.name,
    role: u.role,
    normalized_role: norm,
    active: Boolean(u.active),
    can_discount: isAdmin
      ? true
      : Boolean(
          u.can_discount !== undefined && u.can_discount !== null
            ? u.can_discount
            : norm === "branch_accountant" || norm === "branch_manager"
        ),
    email: u.email,
    phone: u.phone,
    avatar_url: u.avatar_url,
    default_branch_id: u.default_branch_id ?? u.branch_id ?? 1,
    branch_id: u.branch_id ?? u.default_branch_id ?? 1,
    branch_name: u.branch_name || undefined,
    branch_code: u.branch_code || undefined,
    language: u.language,
    timezone: u.timezone,
    status: u.status,
    full_name: u.full_name,
    employee_id: u.employee_id,
    allowed_modules: isSuper ? null : parseModulesField(u.allowed_modules),
    must_change_password: Boolean(u.must_change_password),
    can_access_all_branches: isAdmin ? true : Boolean(u.can_access_all_branches),
    managed_branch_ids: parseManagedBranchIds(u.managed_branch_ids),
    perm_approve: isAdmin ? true : Boolean(u.perm_approve),
    perm_export: isAdmin ? true : (u.perm_export !== undefined ? Boolean(u.perm_export) : true),
    perm_audit: isAdmin ? true : Boolean(u.perm_audit),
    perm_create_invoice: isAdmin ? true : (u.perm_create_invoice !== undefined ? Boolean(u.perm_create_invoice) : true),
    perm_edit_invoice: isAdmin ? true : (u.perm_edit_invoice !== undefined ? Boolean(u.perm_edit_invoice) : true),
    perm_cancel_invoice: isAdmin ? true : (u.perm_cancel_invoice !== undefined ? Boolean(u.perm_cancel_invoice) : true),
    perm_return: isAdmin ? true : (u.perm_return !== undefined ? Boolean(u.perm_return) : true),
    perm_view_prices: isAdmin ? true : (u.perm_view_prices !== undefined ? Boolean(u.perm_view_prices) : true),
    perm_view_profits: isAdmin ? true : (u.perm_view_profits !== undefined ? Boolean(u.perm_view_profits) : true),
    perm_edit_stock: isAdmin ? true : (u.perm_edit_stock !== undefined ? Boolean(u.perm_edit_stock) : true),
    perm_stocktake: isAdmin ? true : (u.perm_stocktake !== undefined ? Boolean(u.perm_stocktake) : true),
    perm_edit_entries: isAdmin ? true : (u.perm_edit_entries !== undefined ? Boolean(u.perm_edit_entries) : true),
    perm_close_periods: isAdmin ? true : (u.perm_close_periods !== undefined ? Boolean(u.perm_close_periods) : true),
    perm_view_salaries: isAdmin ? true : (u.perm_view_salaries !== undefined ? Boolean(u.perm_view_salaries) : true),
  };
};

const USER_SELECT_SQL = `
  SELECT u.id, u.username, u.name, u.role, u.active, u.can_discount, u.email, u.phone, u.avatar_url,
         COALESCE(u.default_branch_id, u.branch_id, 1) as default_branch_id,
         COALESCE(u.branch_id, u.default_branch_id, 1) as branch_id,
         b.name as branch_name, b.code as branch_code,
         u.language, u.timezone, u.status, u.full_name,
         u.employee_id, u.allowed_modules,
         COALESCE(u.must_change_password, 0) as must_change_password,
         COALESCE(u.can_access_all_branches, 0) as can_access_all_branches,
         u.managed_branch_ids,
         COALESCE(u.perm_approve, 0) as perm_approve,
         COALESCE(u.perm_export, 1) as perm_export,
         COALESCE(u.perm_audit, 0) as perm_audit,
         u.perm_create_invoice, u.perm_edit_invoice, u.perm_cancel_invoice, u.perm_return,
         u.perm_view_prices, u.perm_view_profits, u.perm_edit_stock, u.perm_stocktake,
         u.perm_edit_entries, u.perm_close_periods, u.perm_view_salaries
  FROM users u
  LEFT JOIN branches b ON b.id = COALESCE(u.branch_id, u.default_branch_id, 1)
`;

router.get("/users", (req, res) => {
  const user = getAuthUser(req);
  if (!canManageBranchUsers(user)) {
    res.status(403).json({ error: "غير مصرح" });
    return;
  }

  try {
    const allowedBranches = resolveReadableBranchFilter(user, req.query.branch_id);
    let sql = `${USER_SELECT_SQL} WHERE 1=1`;
    const params: any[] = [];

    const branchWhere = buildBranchWhereClause("COALESCE(u.branch_id, u.default_branch_id, 1)", allowedBranches);
    sql += branchWhere.sql;
    params.push(...branchWhere.params);

    if (user.role !== "developer") {
      sql += ` AND LOWER(TRIM(u.role)) != 'developer' AND LOWER(TRIM(u.username)) != 'developer'`;
    }

    if (!isSuperAdminUser(user)) {
      sql += ` AND LOWER(TRIM(u.role)) NOT IN ('super_admin', 'admin', 'developer', 'general_manager') AND LOWER(TRIM(u.username)) != 'admin'`;
    }

    sql += ` ORDER BY u.name`;
    const rows = db.prepare(sql).all(...params) as any[];
    res.json(rows.map(toUser));
  } catch (err: any) {
    if (handleBranchAccessError(res, err)) return;
    res.status(500).json({ error: err.message });
  }
});

router.post("/users", (req, res) => {
  const user = getAuthUser(req);
  if (!canManageBranchUsers(user)) {
    res.status(403).json({ error: "غير مصرح" });
    return;
  }

  try {
    const {
      username, name, role, password, active, can_discount, email, phone, avatar_url,
      default_branch_id, language, timezone, status, full_name,
      employee_id, branch_id, allowed_modules,
      must_change_password, can_access_all_branches, managed_branch_ids,
      perm_approve, perm_export, perm_audit,
      perm_create_invoice, perm_edit_invoice, perm_cancel_invoice, perm_return, perm_view_prices, perm_view_profits,
      perm_edit_stock, perm_stocktake, perm_edit_entries, perm_close_periods, perm_view_salaries,
    } = req.body;

    if (!username || !name || !role || !password) {
      res.status(400).json({ error: "بيانات ناقصة" });
      return;
    }

    const cleanUsername = String(username).trim();
    const cleanRole = String(role).trim();
    const targetNormRole = normalizeRole(cleanRole, cleanUsername);

    if (targetNormRole === "developer" && user.role !== "developer") {
      res.status(403).json({ error: "غير مصرح لغير المطور بتعيين دور المطور" });
      return;
    }

    if (!isSuperAdminUser(user)) {
      if (targetNormRole === "super_admin" || targetNormRole === "developer") {
        res.status(403).json({ error: "غير مصرح لمدير الفرع بإنشاء حساب مدير عام أو صلاحيات شاملة" });
        return;
      }
      if (can_access_all_branches) {
        res.status(403).json({ error: "غير مصرح بمنح صلاحية الوصول لجميع الفروع" });
        return;
      }
    }

    if (targetNormRole === "branch_manager" || must_change_password) {
      const pwdCheck = validateStrongPassword(String(password));
      if (!pwdCheck.valid) {
        res.status(400).json({ error: pwdCheck.error });
        return;
      }
    } else if (String(password).length < 6) {
      res.status(400).json({ error: "كلمة المرور يجب أن تتكون من 6 أحرف على الأقل" });
      return;
    }

    const resolvedBranchId = resolveWritableBranchId(db, user, branch_id ?? default_branch_id);

    const tenantId = Number((user as any).tenant_id || 1);
    if (!isLocalDesktopMode()) {
      const tRow = masterDb.prepare("SELECT max_users FROM cloud_tenants WHERE id = ?").get(tenantId) as any;
      if (tRow?.max_users) {
        const currentUsers = (db.prepare("SELECT COUNT(*) as c FROM users WHERE LOWER(username) != 'developer'").get() as { c: number })?.c || 0;
        if (currentUsers >= Number(tRow.max_users)) {
          res.status(403).json({ error: `تم الوصول للحد الأقصى للمستخدمين المسموح به في باقة المؤسسة (${tRow.max_users} مستخدمين).` });
          return;
        }
      }
      const globalDup = masterDb.prepare("SELECT id FROM users WHERE LOWER(TRIM(username))=LOWER(TRIM(?))").get(cleanUsername);
      if (globalDup) {
        res.status(409).json({ error: `اسم المستخدم (${cleanUsername}) مستخدم مسبقاً في النظام السحابي` });
        return;
      }
    } else {
      const dupLocal = db.prepare("SELECT id FROM users WHERE LOWER(TRIM(username))=LOWER(TRIM(?))").get(cleanUsername);
      if (dupLocal) {
        res.status(409).json({ error: `اسم المستخدم (${cleanUsername}) مستخدم مسبقاً` });
        return;
      }
    }

    const hash = hashPassword(String(password));
    const targetIsAdmin = isAdminRole(cleanRole);
    const targetIsProtectedSuper = isProtectedSuperAccount(cleanRole, cleanUsername);
    const serializedModules = serializeModulesField(allowed_modules, targetIsProtectedSuper);
    const serializedManagedBranches = isSuperAdminUser(user) ? serializeManagedBranches(managed_branch_ids) : null;
    const allBranchesFlag = targetIsAdmin ? 1 : (isSuperAdminUser(user) && can_access_all_branches ? 1 : 0);
    const mustChangeFlag = must_change_password ? 1 : 0;
    const discountFlag = targetIsAdmin
      ? 1
      : can_discount !== undefined
        ? can_discount ? 1 : 0
        : (targetNormRole === "branch_accountant" || targetNormRole === "branch_manager" ? 1 : 0);

    const r = db.prepare(`
      INSERT INTO users (
        username, password_hash, name, role, active, can_discount,
        email, phone, avatar_url, default_branch_id, language, timezone, status, full_name,
        employee_id, branch_id, allowed_modules,
        must_change_password, can_access_all_branches, managed_branch_ids,
        perm_approve, perm_export, perm_audit,
        perm_create_invoice, perm_edit_invoice, perm_cancel_invoice, perm_return, perm_view_prices, perm_view_profits,
        perm_edit_stock, perm_stocktake, perm_edit_entries, perm_close_periods, perm_view_salaries
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      cleanUsername,
      hash,
      name,
      cleanRole,
      active !== false ? 1 : 0,
      discountFlag,
      email ?? null,
      phone ?? null,
      avatar_url ?? null,
      resolvedBranchId,
      language ?? "عربي",
      timezone ?? "GMT+3",
      active !== false ? (status ?? "نشط") : "معطل",
      full_name ?? name,
      employee_id ? Number(employee_id) : null,
      resolvedBranchId,
      serializedModules,
      mustChangeFlag,
      allBranchesFlag,
      serializedManagedBranches,
      targetIsAdmin || perm_approve ? 1 : 0,
      targetIsAdmin || perm_export !== false ? 1 : 0,
      targetIsAdmin || perm_audit ? 1 : 0,
      targetIsAdmin || perm_create_invoice !== false ? 1 : 0,
      targetIsAdmin || perm_edit_invoice !== false ? 1 : 0,
      targetIsAdmin || perm_cancel_invoice !== false ? 1 : 0,
      targetIsAdmin || perm_return !== false ? 1 : 0,
      targetIsAdmin || perm_view_prices !== false ? 1 : 0,
      targetIsAdmin || perm_view_profits !== false ? 1 : 0,
      targetIsAdmin || perm_edit_stock !== false ? 1 : 0,
      targetIsAdmin || perm_stocktake !== false ? 1 : 0,
      targetIsAdmin || perm_edit_entries !== false ? 1 : 0,
      targetIsAdmin || perm_close_periods !== false ? 1 : 0,
      targetIsAdmin || perm_view_salaries !== false ? 1 : 0
    );

    const newUserId = Number(r.lastInsertRowid);
    const u = db.prepare(`${USER_SELECT_SQL} WHERE u.id=?`).get(newUserId) as any;

    if (!isLocalDesktopMode() && tenantId > 1) {
      const existingMaster = masterDb
        .prepare("SELECT id FROM users WHERE LOWER(TRIM(username))=LOWER(TRIM(?)) AND tenant_id=?")
        .get(cleanUsername, tenantId) as { id: number } | undefined;
      if (existingMaster) {
        masterDb.prepare(
          `UPDATE users SET password_hash=?, name=?, role=?, active=?, can_discount=?, email=?, phone=?, status=?, full_name=?,
           allowed_modules=?, branch_id=?, default_branch_id=?, must_change_password=?, can_access_all_branches=?, managed_branch_ids=?,
           perm_approve=?, perm_export=?, perm_audit=? WHERE id=?`
        ).run(
          hash, name, cleanRole, active !== false ? 1 : 0, discountFlag, email ?? null, phone ?? null,
          active !== false ? (status ?? "نشط") : "معطل", full_name ?? name, serializedModules,
          resolvedBranchId, resolvedBranchId, mustChangeFlag, allBranchesFlag, serializedManagedBranches,
          targetIsAdmin || perm_approve ? 1 : 0, targetIsAdmin || perm_export !== false ? 1 : 0, targetIsAdmin || perm_audit ? 1 : 0,
          existingMaster.id
        );
      } else {
        masterDb.prepare(`
          INSERT INTO users (
            username, password_hash, name, role, active, can_discount, tenant_id, email, phone, status, full_name,
            allowed_modules, branch_id, default_branch_id, must_change_password, can_access_all_branches, managed_branch_ids,
            perm_approve, perm_export, perm_audit
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          cleanUsername, hash, name, cleanRole, active !== false ? 1 : 0, discountFlag, tenantId,
          email ?? null, phone ?? null, active !== false ? (status ?? "نشط") : "معطل", full_name ?? name,
          serializedModules, resolvedBranchId, resolvedBranchId, mustChangeFlag, allBranchesFlag, serializedManagedBranches,
          targetIsAdmin || perm_approve ? 1 : 0, targetIsAdmin || perm_export !== false ? 1 : 0, targetIsAdmin || perm_audit ? 1 : 0
        );
      }
      checkpointDatabase(masterDb);
    }
    checkpointDatabase(db);

    recordAuditLog({
      userId: user.id,
      userName: user.name,
      action: `إنشاء مستخدم جديد: ${name} (${cleanUsername})`,
      actionType: "create",
      entityType: "users",
      entityId: newUserId,
      branchId: resolvedBranchId,
      module: "users",
      details: `تم إنشاء حساب مستخدم بدور: ${cleanRole} للفرع رقم ${resolvedBranchId}`,
      newData: { username: cleanUsername, name, role: cleanRole, branch_id: resolvedBranchId, active: active !== false },
    });

    res.status(201).json(toUser(u));
  } catch (err: any) {
    if (handleBranchAccessError(res, err)) return;
    res.status(500).json({ error: err.message });
  }
});

router.put("/users/:id", (req, res) => {
  const user = getAuthUser(req);
  if (!canManageBranchUsers(user)) {
    res.status(403).json({ error: "غير مصرح" });
    return;
  }

  try {
    const targetUser = db.prepare("SELECT * FROM users WHERE id=?").get(req.params.id) as any;
    if (!targetUser) {
      res.status(404).json({ error: "المستخدم غير موجود" });
      return;
    }

    const targetCurrentNorm = normalizeRole(targetUser.role, targetUser.username);
    if (targetCurrentNorm === "developer" && user.role !== "developer") {
      res.status(403).json({ error: "غير مصرح بالتعديل على حساب المطور" });
      return;
    }

    const targetCurrentBranch = Number(targetUser.branch_id || targetUser.default_branch_id || 1);
    if (!isSuperAdminUser(user)) {
      const allowed = getAuthorizedBranchIds(user) || [];
      if (!allowed.includes(targetCurrentBranch)) {
        res.status(403).json({ error: "غير مصرح بتعديل مستخدم تابع لفرع آخر" });
        return;
      }
      if (isProtectedSuperAccount(targetUser.role, targetUser.username)) {
        res.status(403).json({ error: "غير مصرح لمدير الفرع بتعديل حساب الإدارة العليا" });
        return;
      }
    }

    const {
      username, name, role, password, active, can_discount, email, phone, avatar_url,
      default_branch_id, language, timezone, status, full_name,
      employee_id, branch_id, allowed_modules,
      must_change_password, can_access_all_branches, managed_branch_ids,
      perm_approve, perm_export, perm_audit,
      perm_create_invoice, perm_edit_invoice, perm_cancel_invoice, perm_return, perm_view_prices, perm_view_profits,
      perm_edit_stock, perm_stocktake, perm_edit_entries, perm_close_periods, perm_view_salaries,
    } = req.body;

    const targetRole = role ?? targetUser.role;
    const cleanOldU = String(targetUser.username || "").trim();
    const cleanNewU = String(username || targetUser.username || "").trim();
    const nextNormRole = normalizeRole(targetRole, cleanNewU);

    if (nextNormRole === "developer" && user.role !== "developer") {
      res.status(403).json({ error: "غير مصرح لغير المطور بتعيين دور المطور" });
      return;
    }

    if (!isSuperAdminUser(user)) {
      if (nextNormRole === "super_admin" || nextNormRole === "developer") {
        res.status(403).json({ error: "غير مصرح برفع الصلاحيات إلى مدير عام" });
        return;
      }
      if (can_access_all_branches) {
        res.status(403).json({ error: "غير مصرح بمنح صلاحية الوصول لجميع الفروع" });
        return;
      }
      if (branch_id !== undefined && Number(branch_id) !== targetCurrentBranch) {
        res.status(403).json({ error: "غير مصرح لمدير الفرع بنقل المستخدمين بين الفروع" });
        return;
      }
    }

    const resolvedBranchId =
      branch_id !== undefined || default_branch_id !== undefined
        ? resolveWritableBranchId(db, user, branch_id ?? default_branch_id)
        : targetCurrentBranch;

    if (password) {
      if (nextNormRole === "branch_manager" || must_change_password) {
        const pwdCheck = validateStrongPassword(String(password));
        if (!pwdCheck.valid) {
          res.status(400).json({ error: pwdCheck.error });
          return;
        }
      } else if (String(password).length < 6) {
        res.status(400).json({ error: "كلمة المرور يجب أن تتكون من 6 أحرف على الأقل" });
        return;
      }
    }

    const targetIsAdmin = isAdminRole(targetRole);
    const targetIsProtectedSuper = isProtectedSuperAccount(targetRole, cleanNewU);
    const serializedModules = allowed_modules !== undefined
      ? serializeModulesField(allowed_modules, targetIsProtectedSuper)
      : (targetIsProtectedSuper ? null : (targetUser.allowed_modules ?? null));
    const serializedManagedBranches = isSuperAdminUser(user)
      ? (managed_branch_ids !== undefined ? serializeManagedBranches(managed_branch_ids) : targetUser.managed_branch_ids)
      : targetUser.managed_branch_ids;
    const allBranchesFlag = targetIsAdmin
      ? 1
      : isSuperAdminUser(user) && can_access_all_branches !== undefined
        ? (can_access_all_branches ? 1 : 0)
        : Number(targetUser.can_access_all_branches || 0);
    const mustChangeFlag = must_change_password !== undefined
      ? (must_change_password ? 1 : 0)
      : Number(targetUser.must_change_password || 0);

    const discountFlag = targetIsAdmin
      ? 1
      : can_discount !== undefined
        ? (can_discount ? 1 : 0)
        : (targetUser.can_discount !== undefined && targetUser.can_discount !== null
            ? targetUser.can_discount
            : (nextNormRole === "branch_accountant" || nextNormRole === "branch_manager" ? 1 : 0));

    const newPassHash = password ? hashPassword(String(password)) : null;
    const callerTenantId = Number((user as any).tenant_id || 1);

    if (!isLocalDesktopMode() && cleanNewU.toLowerCase() !== cleanOldU.toLowerCase()) {
      const dupMaster = masterDb
        .prepare("SELECT id FROM users WHERE LOWER(TRIM(username))=LOWER(TRIM(?))")
        .get(cleanNewU) as { id: number } | undefined;
      if (dupMaster) {
        res.status(409).json({ error: `اسم المستخدم (${cleanNewU}) مستخدم مسبقاً في النظام السحابي` });
        return;
      }
    }

    const nextActive = active !== undefined ? (active ? 1 : 0) : Number(targetUser.active);
    const nextStatus = status ?? (nextActive ? "نشط" : "معطل");

    if (newPassHash) {
      db.prepare(`
        UPDATE users SET
          username=?, name=?, role=?, password_hash=?, active=?, can_discount=?,
          email=?, phone=?, avatar_url=?, default_branch_id=?, language=?, timezone=?, status=?, full_name=?,
          employee_id=?, branch_id=?, allowed_modules=?,
          must_change_password=?, can_access_all_branches=?, managed_branch_ids=?,
          failed_login_attempts=0, locked_until=NULL,
          perm_approve=?, perm_export=?, perm_audit=?,
          perm_create_invoice=?, perm_edit_invoice=?, perm_cancel_invoice=?, perm_return=?, perm_view_prices=?, perm_view_profits=?,
          perm_edit_stock=?, perm_stocktake=?, perm_edit_entries=?, perm_close_periods=?, perm_view_salaries=?
        WHERE id=?
      `).run(
        cleanNewU, name ?? targetUser.name, targetRole, newPassHash, nextActive, discountFlag,
        email !== undefined ? email : targetUser.email,
        phone !== undefined ? phone : targetUser.phone,
        avatar_url !== undefined ? avatar_url : targetUser.avatar_url,
        resolvedBranchId,
        language ?? targetUser.language ?? "عربي",
        timezone ?? targetUser.timezone ?? "GMT+3",
        nextStatus,
        full_name ?? name ?? targetUser.full_name ?? targetUser.name,
        employee_id !== undefined ? (employee_id ? Number(employee_id) : null) : targetUser.employee_id,
        resolvedBranchId,
        serializedModules,
        mustChangeFlag,
        allBranchesFlag,
        serializedManagedBranches,
        targetIsAdmin || (perm_approve !== undefined ? (perm_approve ? 1 : 0) : Number(targetUser.perm_approve || 0)),
        targetIsAdmin || (perm_export !== undefined ? (perm_export ? 1 : 0) : (targetUser.perm_export !== undefined ? Number(targetUser.perm_export) : 1)),
        targetIsAdmin || (perm_audit !== undefined ? (perm_audit ? 1 : 0) : Number(targetUser.perm_audit || 0)),
        targetIsAdmin || perm_create_invoice !== false ? 1 : 0,
        targetIsAdmin || perm_edit_invoice !== false ? 1 : 0,
        targetIsAdmin || perm_cancel_invoice !== false ? 1 : 0,
        targetIsAdmin || perm_return !== false ? 1 : 0,
        targetIsAdmin || perm_view_prices !== false ? 1 : 0,
        targetIsAdmin || perm_view_profits !== false ? 1 : 0,
        targetIsAdmin || perm_edit_stock !== false ? 1 : 0,
        targetIsAdmin || perm_stocktake !== false ? 1 : 0,
        targetIsAdmin || perm_edit_entries !== false ? 1 : 0,
        targetIsAdmin || perm_close_periods !== false ? 1 : 0,
        targetIsAdmin || perm_view_salaries !== false ? 1 : 0,
        req.params.id
      );
    } else {
      db.prepare(`
        UPDATE users SET
          username=?, name=?, role=?, active=?, can_discount=?,
          email=?, phone=?, avatar_url=?, default_branch_id=?, language=?, timezone=?, status=?, full_name=?,
          employee_id=?, branch_id=?, allowed_modules=?,
          must_change_password=?, can_access_all_branches=?, managed_branch_ids=?,
          failed_login_attempts=CASE WHEN ?=1 THEN 0 ELSE failed_login_attempts END,
          locked_until=CASE WHEN ?=1 THEN NULL ELSE locked_until END,
          perm_approve=?, perm_export=?, perm_audit=?,
          perm_create_invoice=?, perm_edit_invoice=?, perm_cancel_invoice=?, perm_return=?, perm_view_prices=?, perm_view_profits=?,
          perm_edit_stock=?, perm_stocktake=?, perm_edit_entries=?, perm_close_periods=?, perm_view_salaries=?
        WHERE id=?
      `).run(
        cleanNewU, name ?? targetUser.name, targetRole, nextActive, discountFlag,
        email !== undefined ? email : targetUser.email,
        phone !== undefined ? phone : targetUser.phone,
        avatar_url !== undefined ? avatar_url : targetUser.avatar_url,
        resolvedBranchId,
        language ?? targetUser.language ?? "عربي",
        timezone ?? targetUser.timezone ?? "GMT+3",
        nextStatus,
        full_name ?? name ?? targetUser.full_name ?? targetUser.name,
        employee_id !== undefined ? (employee_id ? Number(employee_id) : null) : targetUser.employee_id,
        resolvedBranchId,
        serializedModules,
        mustChangeFlag,
        allBranchesFlag,
        serializedManagedBranches,
        nextActive,
        nextActive,
        targetIsAdmin || (perm_approve !== undefined ? (perm_approve ? 1 : 0) : Number(targetUser.perm_approve || 0)),
        targetIsAdmin || (perm_export !== undefined ? (perm_export ? 1 : 0) : (targetUser.perm_export !== undefined ? Number(targetUser.perm_export) : 1)),
        targetIsAdmin || (perm_audit !== undefined ? (perm_audit ? 1 : 0) : Number(targetUser.perm_audit || 0)),
        targetIsAdmin || perm_create_invoice !== false ? 1 : 0,
        targetIsAdmin || perm_edit_invoice !== false ? 1 : 0,
        targetIsAdmin || perm_cancel_invoice !== false ? 1 : 0,
        targetIsAdmin || perm_return !== false ? 1 : 0,
        targetIsAdmin || perm_view_prices !== false ? 1 : 0,
        targetIsAdmin || perm_view_profits !== false ? 1 : 0,
        targetIsAdmin || perm_edit_stock !== false ? 1 : 0,
        targetIsAdmin || perm_stocktake !== false ? 1 : 0,
        targetIsAdmin || perm_edit_entries !== false ? 1 : 0,
        targetIsAdmin || perm_close_periods !== false ? 1 : 0,
        targetIsAdmin || perm_view_salaries !== false ? 1 : 0,
        req.params.id
      );
    }

    const u = db.prepare(`${USER_SELECT_SQL} WHERE u.id=?`).get(req.params.id) as any;

    if (!isLocalDesktopMode() && callerTenantId > 1) {
      const existingMaster = masterDb
        .prepare("SELECT id FROM users WHERE LOWER(TRIM(username))=LOWER(TRIM(?)) AND tenant_id=?")
        .get(cleanOldU, callerTenantId) as { id: number } | undefined;
      if (existingMaster) {
        if (newPassHash) {
          masterDb.prepare(
            `UPDATE users SET username=?, name=?, role=?, password_hash=?, active=?, can_discount=?, email=?, phone=?, status=?, full_name=?,
             allowed_modules=?, branch_id=?, default_branch_id=?, must_change_password=?, can_access_all_branches=?, managed_branch_ids=?,
             failed_login_attempts=0, locked_until=NULL, perm_approve=?, perm_export=?, perm_audit=? WHERE id=?`
          ).run(
            cleanNewU, name ?? targetUser.name, targetRole, newPassHash, nextActive, discountFlag,
            email ?? null, phone ?? null, nextStatus, full_name ?? name ?? targetUser.name, serializedModules,
            resolvedBranchId, resolvedBranchId, mustChangeFlag, allBranchesFlag, serializedManagedBranches,
            targetIsAdmin || perm_approve ? 1 : 0, targetIsAdmin || perm_export !== false ? 1 : 0, targetIsAdmin || perm_audit ? 1 : 0,
            existingMaster.id
          );
        } else {
          masterDb.prepare(
            `UPDATE users SET username=?, name=?, role=?, active=?, can_discount=?, email=?, phone=?, status=?, full_name=?,
             allowed_modules=?, branch_id=?, default_branch_id=?, must_change_password=?, can_access_all_branches=?, managed_branch_ids=?,
             perm_approve=?, perm_export=?, perm_audit=? WHERE id=?`
          ).run(
            cleanNewU, name ?? targetUser.name, targetRole, nextActive, discountFlag,
            email ?? null, phone ?? null, nextStatus, full_name ?? name ?? targetUser.name, serializedModules,
            resolvedBranchId, resolvedBranchId, mustChangeFlag, allBranchesFlag, serializedManagedBranches,
            targetIsAdmin || perm_approve ? 1 : 0, targetIsAdmin || perm_export !== false ? 1 : 0, targetIsAdmin || perm_audit ? 1 : 0,
            existingMaster.id
          );
        }
      } else {
        masterDb.prepare(
          `INSERT OR IGNORE INTO users (
            username, password_hash, name, role, active, can_discount, tenant_id, email, phone, status, full_name,
            allowed_modules, branch_id, default_branch_id, must_change_password, can_access_all_branches, managed_branch_ids,
            perm_approve, perm_export, perm_audit
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          cleanNewU, newPassHash || targetUser.password_hash, name ?? targetUser.name, targetRole, nextActive, discountFlag, callerTenantId,
          email ?? null, phone ?? null, nextStatus, full_name ?? name ?? targetUser.name, serializedModules,
          resolvedBranchId, resolvedBranchId, mustChangeFlag, allBranchesFlag, serializedManagedBranches,
          targetIsAdmin || perm_approve ? 1 : 0, targetIsAdmin || perm_export !== false ? 1 : 0, targetIsAdmin || perm_audit ? 1 : 0
        );
      }
      checkpointDatabase(masterDb);
    }
    checkpointDatabase(db);

    // Revoke active sessions immediately when password changes, role/branch changes, or account is deactivated
    if (
      newPassHash ||
      nextActive === 0 ||
      targetRole !== targetUser.role ||
      resolvedBranchId !== targetCurrentBranch
    ) {
      revokeUserSessions(callerTenantId, cleanOldU);
      if (cleanNewU !== cleanOldU) revokeUserSessions(callerTenantId, cleanNewU);
    }

    recordAuditLog({
      userId: user.id,
      userName: user.name,
      action: `تعديل بيانات المستخدم: ${name || targetUser.name} (${cleanNewU})`,
      actionType: "update",
      entityType: "users",
      entityId: Number(req.params.id),
      branchId: resolvedBranchId,
      module: "users",
      oldData: { role: targetUser.role, active: targetUser.active, branch_id: targetCurrentBranch },
      newData: { role: targetRole, active: nextActive, branch_id: resolvedBranchId, password_reset: Boolean(newPassHash) },
      details: `تم تعديل بيانات المستخدم. الدور: ${targetRole}، الفرع: ${resolvedBranchId}`,
    });

    res.json(toUser(u));
  } catch (err: any) {
    if (handleBranchAccessError(res, err)) return;
    res.status(500).json({ error: err.message });
  }
});

router.delete("/users/:id", (req, res) => {
  const user = getAuthUser(req);
  if (!canManageBranchUsers(user)) {
    res.status(403).json({ error: "غير مصرح" });
    return;
  }

  try {
    const targetUser = db.prepare("SELECT * FROM users WHERE id=?").get(req.params.id) as any;
    if (!targetUser) {
      res.status(404).json({ error: "المستخدم غير موجود" });
      return;
    }

    if (normalizeRole(targetUser.role, targetUser.username) === "developer" && user.role !== "developer") {
      res.status(403).json({ error: "غير مصرح بحذف حساب المطور" });
      return;
    }

    const targetBranch = Number(targetUser.branch_id || targetUser.default_branch_id || 1);
    if (!isSuperAdminUser(user)) {
      const allowed = getAuthorizedBranchIds(user) || [];
      if (!allowed.includes(targetBranch)) {
        res.status(403).json({ error: "غير مصرح بحذف مستخدم تابع لفرع آخر" });
        return;
      }
      if (isProtectedSuperAccount(targetUser.role, targetUser.username)) {
        res.status(403).json({ error: "غير مصرح بحذف حساب الإدارة العليا" });
        return;
      }
    }

    if (Number(targetUser.id) === Number(user.id)) {
      res.status(400).json({ error: "لا يمكنك حذف حسابك الشخصي أثناء تسجيل الدخول" });
      return;
    }

    const ordersCount = (db.prepare("SELECT COUNT(*) as c FROM orders WHERE user_id = ?").get(req.params.id) as { c: number }).c;
    const shiftsCount = (db.prepare("SELECT COUNT(*) as c FROM cash_shifts WHERE user_id = ?").get(req.params.id) as { c: number }).c;
    const journalCount = (db.prepare("SELECT COUNT(*) as c FROM journal_entries WHERE user_id = ?").get(req.params.id) as { c: number }).c;
    const branchMgrCount = (db.prepare("SELECT COUNT(*) as c FROM branches WHERE manager_user_id = ?").get(req.params.id) as { c: number }).c;

    if (ordersCount > 0 || shiftsCount > 0 || journalCount > 0 || branchMgrCount > 0) {
      res.status(400).json({
        error: "لا يمكن حذف هذا المستخدم نظراً لوجود عمليات بيع، مناوبات نقدية، قيود محاسبية، أو ارتباطه كمدير فرع. يُرجى تعطيل الحساب بدلاً من الحذف للحفاظ على سلامة السجلات.",
      });
      return;
    }

    const callerTenantId = Number((user as any).tenant_id || 1);
    revokeUserSessions(callerTenantId, targetUser.username);
    db.prepare("DELETE FROM users WHERE id=?").run(req.params.id);
    if (!isLocalDesktopMode() && callerTenantId > 1) {
      masterDb.prepare("DELETE FROM users WHERE LOWER(TRIM(username))=LOWER(TRIM(?)) AND tenant_id=?").run(targetUser.username, callerTenantId);
      checkpointDatabase(masterDb);
    }
    checkpointDatabase(db);

    recordAuditLog({
      userId: user.id,
      userName: user.name,
      action: `حذف المستخدم: ${targetUser.name} (${targetUser.username})`,
      actionType: "delete",
      entityType: "users",
      entityId: Number(req.params.id),
      branchId: targetBranch,
      module: "users",
      details: `تم حذف حساب المستخدم بنجاح بعد التأكد من خلوه من الارتباطات المالية`,
    });

    res.status(204).send();
  } catch (err: any) {
    if (handleBranchAccessError(res, err)) return;
    res.status(500).json({ error: err.message });
  }
});

export default router;
