"use client";
import { useEffect, useRef, useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import Layout from "@/components/Layout";
import ConfirmDialog from "@/components/ConfirmDialog";
import PasswordInput from "@/components/PasswordInput";
import { api, User, ApiResponse } from "@/lib/api";
import { useAuth } from "@/lib/auth";

type TenantRole = "sales" | "admin" | "client_admin";

export default function UsersPage() {
  const { user, isAdmin, isSuperAdmin, loading: authLoading } = useAuth();
  const router = useRouter();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<TenantRole>("sales");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editPassword, setEditPassword] = useState("");
  const [editRole, setEditRole] = useState<TenantRole>("sales");
  const [editStatus, setEditStatus] = useState<"active" | "inactive">("active");
  const [savingId, setSavingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<User | null>(null);

  useEffect(() => {
    if (!authLoading && !isAdmin) { router.replace("/dashboard"); return; }
    if (!authLoading) {
      api.get<ApiResponse<User[]>>("/users").then((r) => setUsers(r.data)).finally(() => setLoading(false));
    }
  }, [authLoading, isAdmin, router]);

  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!editingId) return;
    previouslyFocusedRef.current = document.activeElement as HTMLElement | null;

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") cancelEdit();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previouslyFocusedRef.current?.focus();
    };
  }, [editingId]);

  async function handleAddUser(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !password.trim()) return;
    if (users.some((u) => u.email.toLowerCase() === email.trim().toLowerCase())) { setError("A user with this email already exists."); return; }
    if (password.length < 8) { setError("Password must be at least 8 characters."); return; }
    setError(""); setAdding(true);
    try {
      const newUserRole: TenantRole = isSuperAdmin ? role : "sales";
      const res = await api.post<ApiResponse<User>>("/users", { name, email, password, role: newUserRole });
      setUsers((prev) => [...prev, res.data]);
      setName(""); setEmail(""); setPassword(""); setRole("sales");
    } catch (err: unknown) { setError(err instanceof Error ? err.message : "Failed to create user"); }
    finally { setAdding(false); }
  }

  function startEdit(u: User) {
    setError(""); setEditingId(u.id); setEditName(u.name); setEditEmail(u.email);
    setEditPassword(""); setEditRole(u.role === "super_admin" ? "sales" : u.role);
    setEditStatus((u.status as "active" | "inactive") ?? "active");
  }

  function cancelEdit() {
    setEditingId(null); setEditName(""); setEditEmail(""); setEditPassword(""); setEditRole("sales"); setEditStatus("active");
  }

  async function handleUpdateUser(e: FormEvent) {
    e.preventDefault();
    if (!editingId || !editName.trim() || !editEmail.trim()) return;
    if (editPassword.trim() && editPassword.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setError(""); setSavingId(editingId);
    try {
      const body: { name: string; email: string; role: TenantRole; status: "active" | "inactive"; password?: string } = { name: editName, email: editEmail, role: editRole, status: editStatus };
      if (editPassword.trim()) body.password = editPassword;
      const res = await api.put<ApiResponse<User>>(`/users/${editingId}`, body);
      setUsers((prev) => prev.map((u) => (u.id === editingId ? res.data : u)));
      cancelEdit();
    } catch (err: unknown) { setError(err instanceof Error ? err.message : "Failed to update user"); }
    finally { setSavingId(null); }
  }

  async function handleToggleStatus(u: User) {
    if (u.id === user?.id) { setError("You cannot change your own status."); return; }
    setTogglingId(u.id); setError("");
    try {
      const res = await api.patch<ApiResponse<{ id: number; status: string }>>(`/users/${u.id}/toggle-status`, {});
      setUsers((prev) => prev.map((item) => item.id === u.id ? { ...item, status: res.data.status as "active" | "inactive" } : item));
    } catch (err: unknown) { setError(err instanceof Error ? err.message : "Failed to update status"); }
    finally { setTogglingId(null); }
  }

  function requestDeleteUser(u: User) {
    if (u.id === user?.id) { setError("You cannot delete your own account while logged in."); return; }
    setError("");
    setConfirmDeleteUser(u);
  }

  async function handleDeleteUser() {
    if (!confirmDeleteUser) return;
    const u = confirmDeleteUser;
    setError(""); setDeletingId(u.id);
    try {
      await api.delete(`/users/${u.id}`);
      setUsers((prev) => prev.filter((item) => item.id !== u.id));
      if (editingId === u.id) cancelEdit();
    } catch (err: unknown) { setError(err instanceof Error ? err.message : "Failed to delete user"); }
    finally { setDeletingId(null); setConfirmDeleteUser(null); }
  }

  return (
    <Layout>
      <div className="p-6 sm:p-8 bg-background min-h-screen">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground tracking-tight">Users</h1>
          <p className="mt-1 text-foreground/60 text-sm">Manage team members and their permissions</p>
        </div>

        <div className="bg-card rounded-2xl border border-border/50 p-6 mb-6 shadow-sm">
          <h2 className="font-semibold text-foreground mb-4">Add New User</h2>
          {error && <div className="mb-4 bg-primary/10 border border-primary/20 text-primary text-sm rounded-xl px-4 py-3">{error}</div>}
          <form onSubmit={handleAddUser} className="grid grid-cols-2 lg:grid-cols-5 gap-3" autoComplete="off">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" required autoComplete="off" className="px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground placeholder:text-foreground/40 focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all" />
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" required autoComplete="off" className="px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground placeholder:text-foreground/40 focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all" />
            <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" required autoComplete="new-password" wrapperClassName="w-full" className="px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground placeholder:text-foreground/40 focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all" />
            {isSuperAdmin ? (
              <select value={role} onChange={(e) => setRole(e.target.value as TenantRole)} className="px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all">
                <option value="sales">Sales</option>
                <option value="admin">Admin</option>
                <option value="client_admin">Client Admin</option>
              </select>
            ) : (
              <input value="Sales" readOnly aria-label="Role" className="px-3 py-2 bg-input/50 border border-border/50 rounded-xl text-sm text-foreground/60 cursor-not-allowed" />
            )}
            <button type="submit" disabled={adding} className="bg-primary hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed text-primary-foreground text-sm font-semibold px-4 py-2 rounded-xl transition-all shadow-sm shadow-primary/20">
              {adding ? "Adding…" : "Add User"}
            </button>
          </form>
        </div>

        <div className="bg-card rounded-2xl border border-border/50 overflow-hidden shadow-sm">
          {loading ? (
            <div className="flex items-center justify-center py-16 gap-2 text-foreground/50">
              <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              Loading…
            </div>
          ) : users.length === 0 ? (
            <p className="text-center py-16 text-foreground/40 text-sm">No users found.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-input/50 border-b border-border/50">
                <tr>
                  <th className="text-left px-6 py-4 text-xs font-bold text-foreground/50 uppercase tracking-wider">Name</th>
                  <th className="text-left px-6 py-4 text-xs font-bold text-foreground/50 uppercase tracking-wider">Email</th>
                  <th className="text-left px-6 py-4 text-xs font-bold text-foreground/50 uppercase tracking-wider">Role</th>
                  <th className="text-left px-6 py-4 text-xs font-bold text-foreground/50 uppercase tracking-wider">Status</th>
                  <th className="text-right px-6 py-4 text-xs font-bold text-foreground/50 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {users.map((u) => {
                  const isActive = u.status === "active";
                  const isToggling = togglingId === u.id;
                  const isSelf = u.id === user?.id;
                  return (
                    <tr key={u.id} className="hover:bg-input/30 transition-colors duration-150 group">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-sm border transition-transform group-hover:scale-110 ${isActive ? "bg-primary/10 border-primary/20 text-primary" : "bg-foreground/5 border-border/50 text-foreground/40"}`}>
                            {(u.name?.[0] || "U").toUpperCase()}
                          </div>
                          <span className={`font-semibold ${isActive ? "text-foreground" : "text-foreground/40"}`}>{u.name}</span>
                        </div>
                      </td>
                      <td className={`px-6 py-4 ${isActive ? "text-foreground/70" : "text-foreground/40"}`}>{u.email}</td>
                      <td className="px-6 py-4">
                        <span className={`text-xs font-semibold px-2.5 py-1 rounded-full capitalize border ${u.role === "admin" || u.role === "client_admin" ? "bg-primary text-primary-foreground border-primary" : "bg-primary/10 text-primary border-primary/20"}`}>
                          {u.role === "client_admin" ? "Client Admin" : u.role}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(u)}
                          disabled={isToggling || isSelf}
                          title={isSelf ? "Cannot change your own status" : undefined}
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full border transition-all disabled:opacity-50 disabled:cursor-not-allowed ${isActive ? "bg-primary/10 border-primary/20 text-primary hover:bg-primary/20" : "bg-foreground/5 border-border/50 text-foreground/50 hover:bg-foreground/10"}`}
                        >
                          {isToggling ? <span className="w-3 h-3 border border-current border-t-transparent rounded-full animate-spin" /> : <span className={`w-1.5 h-1.5 rounded-full ${isActive ? "bg-primary" : "bg-foreground/40"}`} />}
                          {isActive ? "Active" : "Inactive"}
                        </button>
                      </td>
                      <td className="px-6 py-4 text-right space-x-2">
                        <button type="button" onClick={() => startEdit(u)} className="text-xs font-semibold text-primary px-3 py-1.5 rounded-lg bg-primary/10 border border-primary/20 hover:bg-primary/20 transition-all">Edit</button>
                        <button type="button" onClick={() => requestDeleteUser(u)} disabled={deletingId === u.id || isSelf} className="text-xs font-semibold text-foreground/60 hover:text-foreground px-3 py-1.5 rounded-lg bg-foreground/5 border border-border/50 hover:bg-foreground/10 disabled:opacity-40 disabled:cursor-not-allowed transition-all">
                          {deletingId === u.id ? "Deleting..." : "Delete"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {editingId && (
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50"
            onClick={cancelEdit}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="edit-user-title"
              onClick={(e) => e.stopPropagation()}
              className="bg-card rounded-2xl border border-border/50 shadow-2xl w-full max-w-lg"
            >
              <div className="px-6 py-5 border-b border-border/50 bg-input/30 flex items-center justify-between">
                <h2 id="edit-user-title" className="font-semibold text-foreground">Edit User</h2>
                <button type="button" onClick={cancelEdit} className="text-sm font-semibold text-foreground/50 hover:text-foreground transition-colors px-3 py-1 rounded-lg hover:bg-input">Close</button>
              </div>
              <form onSubmit={handleUpdateUser} className="p-6 space-y-3">
                {error && <div className="bg-primary/10 border border-primary/20 text-primary text-sm rounded-xl px-4 py-3">{error}</div>}
                <input value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Full name" required className="w-full px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground placeholder:text-foreground/40 focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all" />
                <input type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} placeholder="Email" required className="w-full px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground placeholder:text-foreground/40 focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all" />
                <PasswordInput value={editPassword} onChange={(e) => setEditPassword(e.target.value)} placeholder="New password (leave blank to keep current)" autoComplete="new-password" wrapperClassName="w-full" className="px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground placeholder:text-foreground/40 focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all" />
                <div className="grid grid-cols-2 gap-3">
                  <select value={editRole} onChange={(e) => setEditRole(e.target.value as TenantRole)} className="w-full px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all">
                    <option value="sales">Sales</option>
                    <option value="admin">Admin</option>
                    <option value="client_admin">Client Admin</option>
                  </select>
                  <select value={editStatus} onChange={(e) => setEditStatus(e.target.value as "active" | "inactive")} disabled={editingId === user?.id} title={editingId === user?.id ? "Cannot change your own status" : undefined} className="w-full px-3 py-2 bg-input border border-border/50 rounded-xl text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-50 disabled:cursor-not-allowed transition-all">
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
                <div className="flex justify-end gap-3 pt-3">
                  <button type="button" onClick={cancelEdit} className="px-4 py-2 text-sm font-semibold text-foreground/70 border border-border/50 rounded-xl hover:bg-input transition-all">Cancel</button>
                  <button type="submit" disabled={savingId === editingId} className="bg-primary hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed text-primary-foreground text-sm font-semibold px-5 py-2 rounded-xl transition-all shadow-sm shadow-primary/20">
                    {savingId === editingId ? "Saving..." : "Save Changes"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        <ConfirmDialog
          open={confirmDeleteUser !== null}
          title="Delete this user?"
          message={confirmDeleteUser ? `Delete ${confirmDeleteUser.name}? This cannot be undone.` : ""}
          confirmLabel="Delete"
          destructive
          busy={deletingId !== null}
          onConfirm={handleDeleteUser}
          onCancel={() => setConfirmDeleteUser(null)}
        />
      </div>
    </Layout>
  );
}
