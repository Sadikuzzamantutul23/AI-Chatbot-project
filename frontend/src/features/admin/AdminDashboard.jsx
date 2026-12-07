import { useCallback, useEffect, useState } from "react";
import { Activity, ArrowLeft, BarChart3, Check, CircleAlert, Clock3, MessageSquare, RefreshCw, Settings, Trash2, Users, X } from "lucide-react";
import { api } from "../../lib/api";
import { button, danger, icon, panel } from "./adminStyles";
import OverviewPage from "./pages/OverviewPage";
import UsersPage from "./pages/UsersPage";
import ConversationsPage from "./pages/ConversationsPage";
import UsagePage from "./pages/UsagePage";
import ActivityPage from "./pages/ActivityPage";
import SettingsPage from "./pages/SettingsPage";

const sections = [
  ["overview", "Overview", BarChart3], ["users", "Users", Users], ["conversations", "Conversations", MessageSquare],
  ["usage", "AI usage", Activity], ["activity", "Activity log", Clock3], ["settings", "Admin settings", Settings],
];

export default function AdminDashboard({ user, onBack }) {
  const [section, setSection] = useState("overview");
  const [overview, setOverview] = useState(null);
  const [profile, setProfile] = useState(user);
  const [users, setUsers] = useState({ items: [], total: 0 });
  const [conversations, setConversations] = useState({ items: [], total: 0 });
  const [aiRequests, setAIRequests] = useState({ items: [], total: 0 });
  const [activities, setActivities] = useState({ items: [], total: 0 });
  const [selectedUser, setSelectedUser] = useState(null);
  const [selectedConversation, setSelectedConversation] = useState(null);
  const [conversationUserFilter, setConversationUserFilter] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [search, setSearch] = useState("");
  const [userStatus, setUserStatus] = useState("all");
  const [usageStatus, setUsageStatus] = useState("");
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadOverview = useCallback(async () => {
    const [{ data: metrics }, { data: adminProfile }] = await Promise.all([api.get("/api/admin/overview"), api.get("/api/admin/profile")]);
    setOverview(metrics); setProfile(adminProfile);
  }, []);
  const loadUsers = useCallback(async () => { const { data } = await api.get("/api/admin/users", { params: { search: search || undefined, account_status: userStatus, limit: 25, offset } }); setUsers(data); }, [search, userStatus, offset]);
  const loadConversations = useCallback(async () => { const { data } = await api.get("/api/admin/conversations", { params: { search: search || undefined, user_id: conversationUserFilter || undefined, limit: 25, offset } }); setConversations(data); }, [search, conversationUserFilter, offset]);
  const loadUsage = useCallback(async () => { const { data } = await api.get("/api/admin/ai-usage", { params: { request_status: usageStatus || undefined, limit: 25, offset } }); setAIRequests(data); }, [usageStatus, offset]);
  const loadActivities = useCallback(async () => { const { data } = await api.get("/api/admin/activity", { params: { limit: 25, offset } }); setActivities(data); }, [offset]);

  const loadSection = useCallback(async () => {
    try {
      if (section === "overview") await loadOverview();
      if (section === "users") await loadUsers();
      if (section === "conversations") await loadConversations();
      if (section === "usage") await loadUsage();
      if (section === "activity") await loadActivities();
      if (section === "settings") { const { data } = await api.get("/api/admin/profile"); setProfile(data); }
    } catch (requestError) { setError(requestError.response?.data?.detail || "Could not load admin data. Check your access and connection."); }
    finally { setLoading(false); }
  }, [section, loadOverview, loadUsers, loadConversations, loadUsage, loadActivities]);
  useEffect(() => { const task = window.setTimeout(() => { void loadSection(); }, 0); return () => window.clearTimeout(task); }, [loadSection]);

  const loadUserDetail = async (id) => { setError(""); try { const { data } = await api.get(`/api/admin/users/${id}`); setSelectedUser(data); } catch (requestError) { setError(requestError.response?.data?.detail || "Could not load user details."); } };
  const updateSearch = (value) => { setSearch(value); setOffset(0); setLoading(true); };
  const updateUserFilter = (value) => { setUserStatus(value); setOffset(0); setLoading(true); };
  const updateUsageFilter = (value) => { setUsageStatus(value); setOffset(0); setLoading(true); };
  const changePage = (value) => { setOffset(value); setLoading(true); };
  const updateUserStatus = async (target) => { setError(""); setNotice(""); try { const { data } = await api.patch(`/api/admin/users/${target.id}/status`, { is_active: !target.is_active }); setSelectedUser(data); await loadUsers(); setNotice(data.is_active ? "Account activated." : "Account deactivated."); } catch (requestError) { setError(requestError.response?.data?.detail || "Could not update this account."); } };
  const removeUser = async (target) => { setError(""); setNotice(""); try { await api.delete(`/api/admin/users/${target.id}`); setSelectedUser(null); await loadUsers(); setNotice("User and their conversations were deleted."); } catch (requestError) { setError(requestError.response?.data?.detail || "Could not delete this user."); } };
  const openConversation = async (id) => { setError(""); try { const { data } = await api.get(`/api/admin/conversations/${id}`); setSelectedConversation(data); } catch (requestError) { setError(requestError.response?.data?.detail || "Could not load conversation history."); } };
  const removeConversation = async (conversation) => { setError(""); setNotice(""); try { await api.delete(`/api/admin/conversations/${conversation.id}`); setSelectedConversation(null); await loadConversations(); setNotice("Conversation deleted."); } catch (requestError) { setError(requestError.response?.data?.detail || "Could not delete this conversation."); } };

  const content = (() => {
    if (section === "overview") return <OverviewPage data={overview} />;
    if (section === "users") return <UsersPage data={users} search={search} onSearch={updateSearch} status={userStatus} onStatus={updateUserFilter} selected={selectedUser} onSelect={loadUserDetail} onToggle={updateUserStatus} onDelete={(target) => setConfirmDelete({ type: "user", target })} onShowConversations={(id) => { setSearch(""); setOffset(0); setConversationUserFilter(id); setLoading(true); setSection("conversations"); }} currentAdminId={profile?.id} offset={offset} onPage={changePage} />;
    if (section === "conversations") return <ConversationsPage data={conversations} search={search} onSearch={updateSearch} selected={selectedConversation} onSelect={openConversation} onDelete={(target) => setConfirmDelete({ type: "conversation", target })} offset={offset} onPage={changePage} />;
    if (section === "usage") return <UsagePage data={aiRequests} status={usageStatus} onStatus={updateUsageFilter} offset={offset} onPage={changePage} />;
    if (section === "activity") return <ActivityPage data={activities} offset={offset} onPage={changePage} />;
    return <SettingsPage profile={profile} onNotice={setNotice} onError={setError} />;
  })();
  const activeTitle = sections.find(([id]) => id === section)?.[1];

  return <div className="flex h-full min-h-0 w-full bg-page text-ink">
    <aside className="flex w-[220px] shrink-0 flex-col border-r border-border bg-sidebar p-3 max-md:w-[68px] max-md:px-2">
      <div className="mb-6 flex items-center gap-2.5 px-2 py-1"><span className="grid size-9 place-items-center rounded-xl bg-accent-strong text-page">✦</span><div className="grid max-md:hidden"><strong className="text-xs text-ink">Admin console</strong><small className="text-[10px] text-ink-muted">Workspace management</small></div></div>
      <p className="mb-2 px-2 text-[10px] font-bold tracking-widest text-ink-muted max-md:hidden">MANAGE</p>
      <nav className="grid gap-1" aria-label="Admin sections">{sections.map(([id, label, Icon]) => <button key={id} title={label} aria-current={section === id ? "page" : undefined} className={`flex h-10 items-center gap-2.5 rounded-lg px-2.5 text-left text-xs transition-colors max-md:justify-center max-md:px-0 ${section === id ? "bg-accent-soft font-semibold text-accent-strong" : "text-ink-muted hover:bg-surface-hover hover:text-ink"}`} onClick={() => { setSection(id); setOffset(0); setLoading(true); setError(""); setNotice(""); }}><Icon className={icon} /><span className="flex-1 max-md:hidden">{label}</span>{id === "users" && overview && <small className="text-[10px] max-md:hidden">{overview.total_users}</small>}</button>)}</nav>
      <div className="mt-auto border-t border-border pt-3"><div className="mb-2 flex min-w-0 items-center gap-2 px-1"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-bold text-accent-strong">{(profile?.name || user?.name || "A").slice(0, 1).toUpperCase()}</span><div className="grid min-w-0 max-md:hidden"><strong className="overflow-hidden text-ellipsis whitespace-nowrap text-[11px] text-ink-secondary">{profile?.name || user?.name}</strong><small className="overflow-hidden text-ellipsis whitespace-nowrap text-[10px] text-ink-muted">{profile?.email || user?.email}</small></div></div><button className={`${button} w-full justify-start max-md:justify-center max-md:px-0`} onClick={onBack} title="Back to chat"><ArrowLeft className={icon} /><span className="max-md:hidden">Back to chat</span></button></div>
    </aside>
    <section className="min-w-0 flex-1 overflow-y-auto p-7 max-lg:p-5 max-md:p-4">
      <header className="mb-5 flex items-center justify-between gap-4"><div><p className="mb-1 text-[10px] font-bold tracking-[.16em] text-ink-muted">CLARITY / ADMIN</p><h1 className="m-0 text-2xl font-semibold tracking-tight text-ink">{activeTitle}</h1></div><button className={button} onClick={() => { setLoading(true); loadSection(); }} disabled={loading}><RefreshCw className={`${icon} ${loading ? "animate-spin" : ""}`} /> <span className="max-sm:hidden">{loading ? "Loading…" : "Refresh"}</span></button></header>
      {error && <div className="mb-3 flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft px-3 py-2.5 text-xs text-danger" role="alert"><CircleAlert className="size-4 shrink-0" />{error}</div>}{notice && <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-accent/30 bg-accent-soft px-3 py-2.5 text-xs text-accent-strong" role="status"><span className="flex items-center gap-2"><Check className="size-4" />{notice}</span><button aria-label="Dismiss notice" onClick={() => setNotice("")}><X className="size-4" /></button></div>}
      {loading && !overview && section === "overview" ? <div className={`${panel} grid min-h-56 place-items-center text-sm text-ink-muted`}>Loading workspace analytics…</div> : content}
      {section === "conversations" && conversationUserFilter && <button className="mt-3 rounded-full border border-border bg-surface-soft px-3 py-1.5 text-xs text-ink-muted" onClick={() => { setConversationUserFilter(null); setSearch(""); setOffset(0); }}>Filtering by user #{conversationUserFilter} · Clear</button>}
      {confirmDelete && <div className="fixed inset-0 z-50 grid place-items-center bg-scrim p-5"><section className="w-full max-w-[390px] rounded-2xl border border-border bg-surface p-6 shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="admin-delete-title"><span className="grid size-8 place-items-center rounded-lg bg-danger-soft text-danger">!</span><h2 className="mb-1 mt-3 text-base font-semibold text-ink" id="admin-delete-title">Delete {confirmDelete.type === "user" ? "user account" : "conversation"}?</h2><p className="text-xs leading-relaxed text-ink-muted">{confirmDelete.type === "user" ? `This permanently deletes ${confirmDelete.target.email} and their conversations.` : `This permanently deletes “${confirmDelete.target.title}” and its message history.`}</p><div className="mt-5 flex justify-end gap-2"><button className={button} onClick={() => setConfirmDelete(null)}>Cancel</button><button className={danger} onClick={async () => { const action = confirmDelete.type === "user" ? removeUser : removeConversation; await action(confirmDelete.target); setConfirmDelete(null); }}><Trash2 className="size-4" />Delete permanently</button></div></section></div>}
    </section>
  </div>;
}

